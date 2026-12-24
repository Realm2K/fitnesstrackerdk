// Shared parts of the look: icons, back bar, switches, choices, tiles and the dumbbell rack. Each one returns HTML as text.
const UI = (() => {
  const ICON = {
    today: '<path d="M3 9.5v5M6.5 6.5v11M17.5 6.5v11M21 9.5v5M6.5 12h11"/>',
    plan: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8.5 2.8v4M15.5 2.8v4"/>',
    library: '<circle cx="12" cy="4.8" r="2.3"/><path d="M4 9.5h16M9.5 9.5V15l-1.8 6M14.5 9.5V15l1.8 6M9.5 15h5"/>',
    history: '<path d="M4 20.5h16M6.5 16.5v-4M12 16.5v-12M17.5 16.5v-7.5"/>',
    settings: '<path d="M4 7h8M18.5 7H20M4 17h1.5M12 17h8"/><circle cx="15.2" cy="7" r="2.6"/><circle cx="8.8" cy="17" r="2.6"/>',
    back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>', next: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>', close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    check: '<path d="M5 12.8l4.6 4.6L19 7.5"/>', play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
    swap: '<path d="M4 8.5h14M14.5 4.8l3.7 3.7-3.7 3.7M20 15.5H6M9.5 11.8l-3.7 3.7 3.7 3.7"/>', skip: '<path d="M5 6v12l8.5-6zM18 6v12"/>',
    pain: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.2M12 16.7v.1"/>', run: '<circle cx="14.5" cy="4.5" r="2"/><path d="M6.5 10l3.5-2.5 4 2-2.5 4.5 3.5 2.5V21M11 14.5L9.5 18 5 19.5M14.5 10l1.5 2h3.5"/>',
    muscles: '<circle cx="12" cy="4.6" r="2.2"/><path d="M12 9c-3 0-5 .4-6.5 1.5L4 15M12 9c3 0 5 .4 6.5 1.5L20 15M8.5 10v5L8 21M15.5 10v5l.5 6M8.5 15h7"/>',
    bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0111 0v5.5l1.7 1.7H4.8zM10 21h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" fill="currentColor"/>', undo: '<path d="M8 5L4 9l4 4M4.5 9H14a5.5 5.5 0 010 11H8"/>',
  };
  const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
  // One to three bars: how heavy it felt
  const level = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${[1, 2, 3].map(i => `<rect x="${i * 6.5 - 4}" y="${21 - i * 5.8}" width="4.8" height="${i * 5.8}" rx="1.2" ${i <= n ? 'fill="currentColor"' : 'opacity=".45"'}/>`).join('')}</svg>`;
  const back = (label, act, attrs = '') => `<div class="backbar"><button class="back" data-act="${act}" ${attrs}>${icon('back')}${label}</button></div>`;
  // attrs: data-act and whatever it needs. note: a small second line
  const go = (label, attrs, ico = '', note = '') => `<button class="go-row" ${attrs}>${ico ? `<i class="badge">${icon(ico)}</i>` : ''}<span><b>${label}</b>${note ? ` <span class="small soft">${note}</span>` : ''}</span>${icon('next', 'end')}</button>`;
  const toggle = (label, on, act) => `<button class="go-row" role="switch" aria-checked="${!!on}" data-act="${act}"><span><b>${label}</b></span><i class="switch"></i></button>`;
  const stats = list => `<div class="stats">${list.filter(Boolean).map(([n, t]) => `<p><b>${n}</b> <span>${t}</span></p>`).join('')}</div>`;
  // The date as a small calendar page. The date is always in the text beside it too, so this is only for the eye.
  const day = (d, cls = '') => { const x = new Date(d + 'T12:00'), f = o => x.toLocaleDateString('en-GB', o); return `<span class="day ${cls}" aria-hidden="true" data-top="${f({ weekday: 'short' })}" data-day="${x.getDate()}"></span>`; };

  // A row to pick a day from a list
  const pickDay = (d, attrs, note = '') => { const x = new Date(d + 'T12:00'), f = o => x.toLocaleDateString('en-GB', o); return `<button class="pickday" ${attrs}><span><b>${f({ weekday: 'long' })}<span class="vh"> ${f({ day: 'numeric', month: 'long' })}</span></b>${note ? `<span class="small soft">${note}</span>` : ''}</span>${day(d)}</button>`; };

  // 16 sessions, 16 dumbbells: one for each weight from 2 to 32 kg. fresh: the one just earned lands on the shelf.
  // After 16 a new set begins in another colour in front of the full rack, so every session still adds something.
  const PAINT = [['#1d4f91', '#163e73', '#4f82c4'], ['#2c6b45', '#1f5033', '#5c9b75'], ['#8f3a2a', '#6e2a1d', '#c06f5f']];
  function rack(n, fresh) {
    const round = Math.max(0, Math.ceil(n / 16) - 1), here = n - round * 16, paint = r => PAINT[r % PAINT.length], hop = fresh && here === 16;
    const bell = (i, x, y) => {
      const now = i < here, on = now || round > 0, next = i === here, [c1, c2, c3] = paint(now ? round : Math.max(0, round - 1)), h = 17 + i * 1.7, w = 8.5 + i * .45, cy = y - h / 2 - 1.5, body = on ? c1 : next ? '#fff3d0' : '#e6b850', cap = on ? c2 : next ? '#fbe5ab' : '#dcab40';
      const head = s => `<rect x="${s < 0 ? x - 11.5 - w : x + 6.5 + w}" y="${cy - h * .34}" width="5" height="${h * .68}" rx="2" fill="${cap}"/><rect x="${s < 0 ? x - 8 - w : x + 8}" y="${cy - h / 2}" width="${w}" height="${h}" rx="3" fill="${body}"/>${on ? `<rect x="${s < 0 ? x - 6 - w : x + 10}" y="${cy - h / 2 + 2}" width="${w - 4}" height="3" rx="1.5" fill="${c3}"/>` : ''}`;
      return `<g${hop ? ` class="hops" style="animation-delay:${.3 + i * .06}s"` : fresh && i === here - 1 ? ' class="lands"' : ''}><rect x="${x - 9}" y="${cy - 3}" width="18" height="6" fill="${on ? '#5d6a7b' : cap}"/>${head(-1)}${head(1)}</g>`;
    };
    const shelf = y => `<rect x="6" y="${y}" width="508" height="5" fill="#b9822c"/><rect x="6" y="${y + 5}" width="508" height="7" fill="#7f5611"/>`;
    const post = x => `<rect x="${x}" y="40" width="9" height="102" rx="2" fill="#6b470c"/>`;
    return `<svg viewBox="0 0 520 142" role="img" aria-label="${n > 16 ? `Rack full, ${here} of 16 dumbbells in a new colour` : `${n} of 16 dumbbells filled`}">${post(8)}${post(503)}${[54, 124].map((y, r) => shelf(y) + Array.from({ length: 8 }, (_, c) => bell(r * 8 + c, 46 + c * 61.2, y)).join('')).join('')}</svg>`;
  }
  return { icon, level, back, go, toggle, stats, day, pickDay, rack };
})();
