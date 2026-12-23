{
  const E = Engine, $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ui = { tab: 'today', view: null, id: null, focus: null, pick: null, sheet: null, waited: false, ex: null, from: null, fig: 'move', pt: null, gen: null, run: null };

  // ---- data access ----
  const sessions = () => Store.list('sessions');
  const settings = () => { const s = { ...DEFAULT_SETTINGS }; const o = Store.get('meta/settings') || {}; for (const k in s) if (typeof o[k] === 'number') s[k] = o[k]; const e = easier(); if (e.from) s.easyFrom = e.from; return s; };
  const easier = () => Store.get('meta/easier') || {}; // { from: first day of an easier week, no: day you said not now }
  const pain = () => Store.get('meta/pain') || {};
  const hurts = ex => !!(pain()[ex] && pain()[ex].on);
  const setPain = (ex, on) => Store.put('meta/pain', { ...pain(), [ex]: { on, at: today() } });
  const plan = () => { const p = Store.get('meta/plan'); return p && E.validPlan(p) ? p : DEFAULT_PLAN; };
  const moves = () => { const m = Store.get('meta/moves') || {}, o = {}; for (const k in m) if (m[k] && /^\d{4}-\d\d-\d\d$/.test(m[k].to)) o[k] = m[k]; return o; };
  const upNext = (d = today()) => E.next(sessions(), d, plan(), settings(), moves());
  // Every plan change keeps the plan from before, so it can be undone
  const planLog = () => ((Store.get('meta/planlog') || {}).list || []).filter(x => x && E.validPlan(x.plan));
  function setPlan(p) { Store.put('meta/planlog', { list: [...planLog(), { at: new Date().toISOString(), plan: plan() }].slice(-20) }); Store.put('meta/plan', p); }
  const editPlan = f => { const p = Store.clone(plan()); f(p); if (E.validPlan(p)) setPlan(p); };
  const today = () => E.localDate();
  const active = () => sessions().filter(s => s.status === 'active' && !s.deletedAt).sort((a, b) => a.startedAt < b.startedAt ? 1 : -1)[0];
  const save = s => Store.put('sessions/' + s.id, s);
  const edit = (id, f) => { const s = Store.clone(Store.get('sessions/' + id)); f(s); return save(s); };
  const info = ex => EXERCISES[ex] || { name: ex, load: 'pair', start: 8, rest: 'long', cue: '' };
  const wname = s => s.name || (plan().workouts[s.workout] || {}).name || 'Workout ' + s.workout;

  // ---- text ----
  const fmtDay = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d + 'T12:00').toLocaleDateString('en-GB', o);
  const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const each = ex => info(ex).load === 'pair' ? 'kg each' : 'kg';
  const amount = x => x.kg ? `${x.kg} kg × ${x.reps}` : `${x.reps} reps`;
  const setsText = sets => {
    if (sets.every(s => !s.kg)) return sets.map(s => s.reps).join(', ') + ' reps';
    const kgs = [...new Set(sets.map(s => s.kg))];
    return kgs.length === 1 ? `${kgs[0]} kg × ${sets.map(s => s.reps).join(', ')}` : sets.map(s => `${s.kg} × ${s.reps}`).join(', ');
  };
  const targetText = t => {
    const same = t.sets.every(s => s.kg === t.sets[0].kg && s.reps === t.sets[0].reps);
    return same ? `${t.sets[0].kg ? t.sets[0].kg + ' kg, ' : ''}${t.sets.length} × ${t.sets[0].reps}` : setsText(t.sets);
  };
  const nSets = n => `${n} set${n === 1 ? '' : 's'}`;
  let toastT; function toast(m) { const t = $('toast'); t.textContent = m; t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => t.className = '', 2600); }

  // ---- sound and keeping the screen on ----
  let ctx = null, lock = null, lockState = 'unknown';
  function wakeAudio() { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume(); } catch { ctx = null; } }
  function beep() {
    if (Phone.on) { if (settings().sound) Phone.call('beep'); return; }
    if (!settings().sound || !ctx || ctx.state !== 'running') return;
    [0, .28, .56].forEach((t, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t; o.frequency.value = i === 2 ? 1175 : 880; g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.5, at + .02); g.gain.exponentialRampToValueAtTime(.0001, at + .22); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .24); });
  }
  async function stayAwake() {
    if (Phone.on) { lockState = 'yes'; Phone.call('awake', { on: true }); return; }
    if (!navigator.wakeLock) { lockState = 'no'; return; }
    if (lock && !lock.released) return;
    try { lock = await navigator.wakeLock.request('screen'); lockState = 'yes'; } catch { lockState = 'no'; }
  }
  const letSleep = () => { Phone.call('awake', { on: false }); if (lock) lock.release().catch(() => {}); lock = null; };

  // ---- extra screens and lines, in extra.js ----
  const X = Extra({ E, ui, esc, info, today, settings, sessions, plan, pain, upNext, moves, fmtDay, amount, toast,
    planUse: ex => planUse(ex), render: () => render(), sheet: s => sheet(s), open: id => ACT.open({ id }), start: (key, mode) => start(key, mode) });

  // ---- pictures ----
  // 16 sessions, 16 dumbbells: one for each weight from 2 to 32 kg
  function rack(n) {
    let s = '';
    for (let r = 0; r < 2; r++) {
      const y = r ? 116 : 52;
      s += `<rect x="4" y="${y + 1}" width="512" height="7" rx="3" fill="#7a5410"/>`;
      for (let c = 0; c < 8; c++) {
        const i = r * 8 + c, on = i < n, x = 36 + c * 64, h = 15 + i * 1.5, w = 8 + i * .35, cy = y - h / 2 - 1, col = on ? '#1d4f91' : 'none', ln = on ? '#1d4f91' : '#a87b22';
        s += `<g fill="${col}" stroke="${ln}" stroke-width="2" ${on ? '' : 'stroke-dasharray="4 3"'}><rect x="${x - 9 - w}" y="${cy - h / 2}" width="${w}" height="${h}" rx="3"/><rect x="${x + 9}" y="${cy - h / 2}" width="${w}" height="${h}" rx="3"/><rect x="${x - 9}" y="${cy - 3}" width="18" height="6" stroke-width="1.5"/></g>`;
      }
    }
    return `<svg viewBox="0 0 520 126" role="img" aria-label="${Math.min(n, 16)} of 16 dumbbells filled">${s}<rect x="8" y="44" width="7" height="82" fill="#7a5410"/><rect x="505" y="44" width="7" height="82" fill="#7a5410"/></svg>`;
  }
  // The 3D figure is redrawn about 30 times a second while it is on screen
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const fig = (ex, moving) => !LIB[ex] ? '' : moving === true ? Figure.live(ex, still.matches ? 1 : 'move') : Figure.still(ex, moving);
  let drawn = 0;
  (function frame(now) {
    requestAnimationFrame(frame);
    if (now - drawn < 30 || document.hidden) return;
    drawn = now; Figure.tick(now);
  })(0);
  const ICON = { plan: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', library: '<path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/>', today: '<path d="M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12"/>', history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>' };

  // ---- today ----
  function saveNote() {
    const s = Store.status();
    if (Phone.on && s !== 'risk') return s === 'local' ? `<p class="alert"><b>Your phone is not saving properly.</b> Export a backup from Settings, then restart the app.</p>` : '';
    if (s === 'risk') return `<p class="alert"><b>Not saved.</b> This browser is blocking storage. Export a backup from Settings before you close the app.</p>`;
    if (s === 'local') return `<p class="note small">Saved on this phone only right now. Export a backup from Settings now and then.</p>`;
    return '';
  }
  function alertNote() {
    const n = [];
    if (Phone.on && !sessions().length) n.push('<div class="note"><p><b>Used the web version before?</b> Export a backup there, then bring it in here.</p><button class="plain" data-act="import">Import a backup</button></div>');
    if (Phone.on && Phone.alerts === 'undecided') n.push('<div class="note"><p><b>Allow alerts</b> to hear that rest is over with the phone locked, and to get a reminder on training days.</p><button class="second" data-act="alerts" style="margin-top:10px">Allow alerts</button></div>');
    return n.join('');
  }
  function viewToday() {
    const S = settings(), all = sessions(), d = today(), act = active(), nx = upNext(d), st = E.streak(all, d, S), ph = E.phase(all, d, S), total = E.counted(all, S).length;
    const key = ui.pick || nx.workout, other = plan().order.filter(k => k !== key), w = plan().workouts[key];
    const entries = E.build(key, 'full', all, d, plan(), S, pain()), mid = E.build(key, 'mid', all, d, plan(), S, pain()), short = E.build(key, 'short', all, d, plan(), S, pain());
    const one = entries.every(e => e.target.reason === entries[0].target.reason) ? entries[0].target.reason : '';
    const items = w.items.map(i => i.ex), reordered = entries.some(e => e.split) || entries.map(e => e.ex).join() !== items.filter(x => entries.some(e => e.ex === x)).join();
    let hello = '';
    if (ph.gap >= S.comebackDays1) hello = `<p class="note"><b>Good to see you.</b> Your history is all here. Today is lighter on purpose, so just enjoy getting going again.</p>`;
    else if (E.easyOn(d, S)) hello = `<div class="note"><p><b>Easier week until ${fmtDay(E.addDays(S.easyFrom, 6), { weekday: 'long' })}.</b> Same weights, 2 sets, 3 fewer reps. It counts in full.</p><button class="plain" data-act="easier-end">Back to normal now</button></div>`;
    else if (E.easierWeek(all, d, S, easier().no)) { const x = E.easierWeek(all, d, S, easier().no); hello = `<div class="note"><p><b>${esc(x.reason)}</b> ${x.kind === 'drop' ? 'That often means you need rest, not more effort.' : 'A lighter one now helps you keep going.'} Want an easier week? Same weights, 2 sets, 3 fewer reps.</p><div class="pair" style="margin-top:10px"><button class="second" data-act="easier-yes">Easier week</button><button class="second" data-act="easier-no">Not now</button></div></div>`; }
    else if (X.hello(st, d)) hello = X.hello(st, d);
    else if (E.isEasyWeek(all, d, S)) hello = `<p class="note"><b>Week ${ph.week} is short on purpose.</b> Fewer sets at the end, and the short version counts just as much.</p>`;
    else if (ph.week === S.easyWeekTo + 1 && total) hello = `<p class="note"><b>You got past week ${S.easyWeekTo}.</b> That is where most people stop. Look at you.</p>`;
    else if (nx.backup && total) hello = `<p class="note">${fmtDay(nx.date, { weekday: 'long' })} works as a backup day this week. The short version is fine too.</p>`;
    else hello = X.tip(d);
    const when = nx.doneToday ? `Done for today. Next up ${fmtDay(nx.date)}.` : nx.date === d ? 'Planned for today' : `Planned for ${fmtDay(nx.date)}${nx.moved ? ', moved by you' : ''}`;
    return `<div class="rack">${rack(X.filled(total))}<p class="rackline"><b>${X.countLine(total)}</b><span>${st.now ? `${st.now}-week streak` : `${st.thisWeek} of ${S.sessionsPerWeek} this week`}</span></p></div>
    <div class="stack">${saveNote()}${act ? `<p class="note"><b>${esc(wname(act))} is still open.</b> ${nSets(E.setCount(act))} saved.</p><button class="big" data-act="resume">Continue workout</button><button class="plain" data-act="ask-finish">Finish or cancel it</button>` : ''}</div>
    ${act ? '' : `<h1>${esc(w.name)}</h1><p class="soft">${when}</p>
    <div class="go">${hello}<button class="${nx.doneToday ? 'second' : 'big'}" data-act="start" data-mode="full" data-key="${esc(key)}">Start, about ${E.minutes(entries, 'full', S)} min</button>
    <div class="pair"><button class="second" data-act="start" data-mode="short" data-key="${esc(key)}">Short, ${E.minutes(short, 'short', S)} min</button><button class="second" data-act="start" data-mode="mid" data-key="${esc(key)}">Medium, ${E.minutes(mid, 'mid', S)} min</button></div>
    ${key === nx.workout ? X.later(nx, d) : ''}
    ${alertNote()}</div>
    <div class="section"><h2>What you'll do</h2>${one ? `<p class="small soft">${esc(one)}</p>` : ''}<ul class="lifts">${entries.map(e => `<li><button class="row" data-act="show" data-ex="${esc(e.ex)}"><b>${esc(info(e.ex).name)}</b><span class="num">${esc(targetText(e.target))}</span></button>${one ? '' : `<p class="small soft">${esc(e.target.reason)}</p>`}</li>`).join('')}</ul>
    ${reordered ? '<p class="small soft">Order changed so you adjust the dumbbells less. <button class="link" data-act="my-order">Use my order</button></p>' : ''}${other.map(k => `<button class="plain" data-act="pick" data-key="${esc(k)}">Do ${esc(plan().workouts[k].name)} instead</button>`).join('')}</div>`}
    ${E.dow(d) === 5 && !act && nx.date !== d ? '<p class="note" style="margin-top:18px"><b>Saturday is a free extra.</b> An easy run or a short workout if you feel like it. Resting is just as good.</p>' : ''}
    ${act ? '' : '<button class="plain" data-act="run">Log a run</button>'}
    ${weekCard(all, d, st, S)}`;
  }

  // What you did, what improved, what is next. A week without training is simply not shown.
  function weekText(all, monday, S) {
    const x = E.week(all, monday, S); if (!x.sessions && !x.runs) return '';
    return `${x.sessions ? `<p>${x.sessions} session${x.sessions > 1 ? 's' : ''}, ${nSets(x.sets)}${x.minutes ? `, ${x.minutes} minutes` : ''}.</p>` : ''}${x.runs ? `<p>${x.runs} run${x.runs > 1 ? 's' : ''}, ${x.km} km.</p>` : ''}${x.better.length ? `<p><b>What improved</b></p><ul class="lifts">${x.better.slice(0, 5).map(b => `<li><p class="row"><b>${esc(info(b.ex).name)}</b><span class="num">${amount(b.to)}</span></p><p class="small soft">Up from ${amount(b.from)}</p></li>`).join('')}</ul>` : ''}`;
  }
  function weekCard(all, d, st, S) {
    const mon = E.weekStart(d), now = weekText(all, mon, S), last = !now && weekText(all, E.addDays(mon, -7), S), nx = upNext(d);
    if (!now && !last) return '';
    return `<div class="section"><h2>${last ? 'Last week' : 'This week'}</h2>${now || last}<p>Next: ${esc(plan().workouts[nx.workout].name)}, ${nx.date === d ? 'today' : fmtDay(nx.date)}.</p>
      <p class="small soft">${st.now ? `Streak: ${st.now} week${st.now > 1 ? 's' : ''}. ` : ''}${st.best > st.now ? `Best: ${st.best} week${st.best > 1 ? 's' : ''}. ` : ''}${X.spareLine(st)}A week counts with ${S.sessionsPerWeek} sessions, short ones included.</p></div>`;
  }

  // ---- workout ----
  function start(key, mode) {
    wakeAudio(); stayAwake(); if (Phone.alerts === 'undecided') Phone.ask().then(render);
    const S = settings(), now = new Date(), id = E.localDate(now) + '-' + Math.random().toString(36).slice(2, 9);
    save({ id, type: 'lift', workout: key, name: plan().workouts[key].name, mode, status: 'active', date: E.localDate(now), startedAt: now.toISOString(), warm: false, entries: E.build(key, mode, sessions(), E.localDate(now), plan(), S, pain()), rest: null, draft: null });
    ui.view = 'workout'; ui.focus = null; ui.pick = null; scrollTo(0, 0); render();
  }
  const complete = e => e.skipped || e.sets.length >= E.planned(e);
  // Exercises waiting for Easy / Good / Too hard. A pair is asked about when both are done.
  const toRate = s => s.entries.map((e, i) => i).filter(i => { const e = s.entries[i]; return e.sets.length && !e.rating && !e.noRate && complete(e) && (!e.pair || s.entries.every(x => x.pair !== e.pair || complete(x))); });
  function draftFor(s, cur) {
    if (s.draft && s.draft.e === cur.e && s.draft.set === cur.set) return s.draft;
    const e = s.entries[cur.e], ts = e.target.sets, t = ts[Math.min(cur.set, ts.length - 1)], prev = e.sets[cur.set - 1], pt = ts[Math.min(cur.set - 1, ts.length - 1)];
    const own = prev && pt && prev.kg !== pt.kg; // you chose another weight, so keep it
    return { e: cur.e, set: cur.set, kg: own ? prev.kg : t.kg, reps: own ? prev.reps : t.reps };
  }
  function lastKg(s, e) { const x = s.entries[e].sets; return x.length ? x[x.length - 1].kg : null; }
  const chip = (s, i, j, now) => { const e = s.entries[i], x = e.sets[j], t = e.target.sets[Math.min(j, e.target.sets.length - 1)]; return x ? `<button class="chip done" data-act="edit-set" data-id="${esc(s.id)}" data-e="${i}" data-s="${j}" aria-label="Set ${j + 1}, ${x.kg ? x.kg + ' kg, ' : ''}${x.reps} reps. Edit">${x.kg ? x.kg + ' × ' : ''}${x.reps}</button>` : `<span class="chip${now ? ' now' : ''} soft">${t.kg ? t.kg + ' × ' : ''}${t.reps}</span>`; };
  const warmSet = s => { const e = s.entries[0], kg = e.target.sets[0].kg; return `${info(e.ex).name}: ${kg ? `8 easy reps with ${E.roundDown(kg / 2)} kg${kg >= 24 ? `, then 4 with ${E.roundDown(kg * .75)} kg` : ''}` : '5 easy reps'}`; };
  function dockRest(s) {
    if (!s.rest) return '';
    return `<div class="rest" id="rest"><span class="fill" id="fill"></span><span class="t" id="time" role="timer"></span><button data-act="rest" data-n="-15" aria-label="15 seconds less">−15</button><button data-act="rest" data-n="15" aria-label="15 seconds more">+15</button><button data-act="rest-skip">Skip</button></div>`;
  }
  function viewWorkout(s) {
    const S = settings(), cur = E.current(s.entries, ui.focus), rate = toRate(s);
    const head = `<div class="top"><button class="plain" data-act="leave">Back</button><span class="soft">${esc(wname(s))}${{ short: ', short', mid: ', medium' }[s.mode] || ''}</span><button class="plain" data-act="ask-finish">Finish</button></div>
      <div class="bar" aria-hidden="true">${s.entries.map(e => `<i><b style="width:${e.skipped ? 0 : Math.min(100, e.sets.length / E.planned(e) * 100)}%"></b></i>`).join('')}</div>${Store.status() === 'risk' ? saveNote() : ''}`;
    if (!s.warm) return `${head}<h1>Warm up first</h1><p class="soft">${{ short: 'About 2 minutes.', mid: 'About 3 minutes.' }[s.mode] || 'About 5 minutes.'} Easy pace.</p>
      <ul class="lifts" style="margin-top:14px">${[...WARMUP[s.mode] || WARMUP.full, warmSet(s)].map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <p class="note" style="margin-top:18px">You train without a spotter. On every set, stop while you still have 1 or 2 good reps left.</p>
      <div class="dock"><div><button class="big" data-act="warm">Warm-up done</button></div></div>`;
    if (rate.length) return `${head}${rate.map(i => `<h1>How was ${esc(info(s.entries[i].ex).name.toLowerCase())}?</h1><p class="soft">${esc(setsText(s.entries[i].sets))}</p>
      <div class="rate">${[['easy', 'Easy'], ['good', 'Good'], ['hard', 'Too hard']].map(([v, l]) => `<button data-act="rate" data-e="${i}" data-v="${v}">${l}</button>`).join('')}</div>`).join('')}
      <div class="chips">${rate.flatMap(i => s.entries[i].sets.map((x, j) => chip(s, i, j))).join('')}</div>
      <p class="small soft">Tap a set to correct it.</p><button class="plain" data-act="add-set" data-e="${rate[0]}">Do one more set</button><button class="plain" data-act="no-rate" style="margin-left:18px">Skip this question</button>
      ${s.rest ? `<div class="dock"><div>${dockRest(s)}</div></div>` : ''}`;
    if (!cur) return `${head}<h1>That's all of it.</h1><p class="soft">${nSets(E.setCount(s))} saved.</p>${others(s, -1)}
      <div class="dock"><div><button class="big" data-act="finish">Finish workout</button></div></div>`;
    const e = s.entries[cur.e], x = info(e.ex), d = draftFor(s, cur), n = E.planned(e), last = E.perfs(e.ex, sessions()).pop(), was = lastKg(s, cur.e);
    const partner = e.pair ? s.entries.filter(y => y.pair === e.pair && y !== e).map(y => info(y.ex).name.toLowerCase()).join(', ') : '';
    const check = d.kg && (was === null || was !== d.kg) ? `Check the locks: ${d.kg} kg${x.load === 'pair' ? ' on both' : ''}.` : '';
    return `${head}<div class="lift"><div><h1>${esc(x.name)}</h1>
      <p class="soft">Set ${cur.set + 1} of ${n}${x.perSide ? ', reps per side' : ''}${partner ? `, alternating with ${esc(partner)}` : ''}</p></div>${LIB[e.ex] ? `<button class="how" data-act="show" data-ex="${esc(e.ex)}" aria-label="How to do ${esc(x.name)}">${fig(e.ex, true)}</button>` : ''}</div>
      <div class="chips">${Array.from({ length: n }, (_, j) => chip(s, cur.e, j, j === cur.set)).join('')}</div>
      ${last ? `<p>Last time: <b>${esc(setsText(last.sets))}</b></p>` : ''}<p class="small soft">${esc(e.target.reason)}${e.target.tip ? ` <b>${esc(e.target.tip)}</b>` : ''}</p>
      ${X.noteLine(e.ex)}
      ${X.warmLine(s, cur)}
      ${E.isBody(e.ex) ? '' : dial('kg', d.kg, each(e.ex), 'open-kg')}${dial('reps', d.reps, 'reps', 'open-reps')}
      <p class="small soft" style="margin-top:12px">${esc(x.cue)}</p>
      ${X.noteAdd(e.ex)}
      <div class="three"><button data-act="ask-swap" data-e="${cur.e}">Swap</button><button data-act="skip" data-e="${cur.e}">Skip</button>${hurts(e.ex) ? `<button data-act="fine" data-ex="${esc(e.ex)}">Feels fine again</button>` : `<button data-act="ask-pain" data-e="${cur.e}">This hurts</button>`}</div>${others(s, cur.e)}
      <div class="dock"><div>${dockRest(s)}<p class="small">${check ? `<b>${check}</b> ` : ''}${x.press ? 'No spotter: stop 2 reps early.' : 'Stop 1–2 reps early.'}</p><button class="big" data-act="log">Log set</button></div></div>`;
  }
  const dial = (act, v, unit, open) => `<div class="dial"><button class="pm" data-act="${act}" data-n="-1" aria-label="Less, ${unit}">−</button><button class="val" ${open ? `data-act="${open}"` : 'tabindex="-1"'} aria-label="${v} ${unit}">${v}<small>${unit}</small></button><button class="pm" data-act="${act}" data-n="1" aria-label="More, ${unit}">+</button></div>`;
  function others(s, cur) {
    const rest = s.entries.map((e, i) => i).filter(i => i !== cur);
    return rest.length ? `<div class="section"><h2>Rest of the workout</h2><ul class="lifts">${rest.map(i => { const e = s.entries[i]; return `<li><p class="row"><b>${esc(info(e.ex).name)}</b><span class="small soft">${e.skipped ? 'skipped' : e.cut ? `${nSets(e.sets.length)}, then swapped` : `${e.sets.length} of ${E.planned(e)} sets`}</span></p>${complete(e) && !e.skipped ? '' : `<button class="plain" data-act="${e.skipped ? 'unskip' : 'jump'}" data-e="${i}">${e.skipped ? 'Bring it back' : 'Do this now'}</button>`}</li>`; }).join('')}</ul></div>` : '';
  }
  function log(s) {
    const S = settings(), cur = E.current(s.entries, ui.focus), d = draftFor(s, cur);
    wakeAudio(); stayAwake();
    s = edit(s.id, x => {
      // Opened earlier but first lifted today: today is the training day
      if (!E.setCount(x) && x.date !== today()) { x.date = today(); x.startedAt = new Date().toISOString(); }
      x.entries[cur.e].sets.push({ kg: d.kg, reps: d.reps, at: new Date().toISOString() }); x.draft = null;
      const r = E.restAfter(x.entries, cur.e, x.mode, S), more = E.current(x.entries, null);
      x.rest = more && r ? { endsAt: Date.now() + r * 1000, total: r } : null;
    });
    X.logged(s, cur.e);
    if (ui.focus !== null && complete(s.entries[ui.focus])) ui.focus = null;
    scrollTo(0, 0);
  }
  const over = { at: 0 };
  function tick() {
    const s = active(), t = $('time');
    if (!s || !s.rest) return;
    const left = Math.ceil((s.rest.endsAt - Date.now()) / 1000), box = $('rest');
    if (left <= 0 && over.at !== s.rest.endsAt) { if (left > -3) beep(); over.at = s.rest.endsAt; }
    if (!t) return;
    box.classList.toggle('over', left <= 0);
    t.textContent = left > 0 ? clock(left) : left > -3 ? 'Next set' : `Next set +${clock(-left)}`;
    $('fill').style.width = Math.max(0, Math.min(100, 100 - left / s.rest.total * 100)) + '%';
  }
  setInterval(tick, 250);

  // ---- alerts from the iPhone app: rest over with the phone locked, and training days ----
  const RESTALERT = 'Rest is over';
  function restAlert() {
    const s = active(); if (!s || !s.rest || s.rest.endsAt <= Date.now()) return null;
    const cur = E.current(s.entries, ui.focus); if (!cur) return null;
    const d = draftFor(s, cur);
    return { at: s.rest.endsAt / 1000, title: RESTALERT, body: `${info(s.entries[cur.e].ex).name}, set ${cur.set + 1}: ${amount(d)}`, sound: !!settings().sound };
  }
  function reminderList() {
    const S = settings(), d = today(), now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    if (!S.remind) return [];
    const busy = sessions().some(s => s.date === d && !s.deletedAt && (s.status === 'active' || (s.status === 'done' && s.type !== 'run')));
    return E.reminders(sessions(), d, plan(), S, moves()).filter(x => x.date !== d || (!busy && S.remindAt > mins)).map(x => {
      const name = plan().workouts[x.workout].name;
      return { id: x.date, at: [...x.date.split('-').map(Number), Math.floor(S.remindAt / 60), S.remindAt % 60],
        title: x.backup ? `${name} fits today` : `${name} today`,
        body: x.gap >= S.comebackDays1 ? 'It starts lighter than last time. The short version counts just as much.' : x.backup && x.full ? 'One more makes a full week. The short version counts just as much.' : 'Short on time? The short version counts just as much.' };
    });
  }
  function syncAlerts() { if (Phone.on && Store.loaded) { Phone.rest(restAlert()); Phone.reminders(reminderList()); } }
  // Coming back to the app: tapping the rest alert opens the workout
  async function comeBack() {
    if (!Phone.on) return;
    const from = await Phone.call('opened').catch(() => ''); await Phone.check();
    if (from === 'rest' && active()) ACT.resume(); else render();
    syncAlerts();
  }

  // ---- finish ----
  function finish(s) {
    edit(s.id, x => { const at = x.entries.flatMap(e => e.sets.map(s => s.at || '')).sort().pop(), old = at && Date.now() - Date.parse(at) > 36e5; x.status = 'done'; x.endedAt = old ? at : new Date().toISOString(); x.rest = null; x.draft = null; });
    letSleep(); ui.view = 'finish'; ui.id = s.id; ui.focus = null; ui.sheet = null; scrollTo(0, 0); render(); Store.flush();
  }
  function viewFinish(s) {
    const S = settings(), all = sessions(), ok = E.counts(s, S), total = E.counted(all, S).length, recs = E.records(s, all), nx = upNext(), ph = E.phase(all, today(), S), st = E.streak(all, today(), S);
    const mins = Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 6e4));
    const goal = ok && X.goalText(total);
    const past = ph.week === S.easyWeekTo && st.thisWeek === S.sessionsPerWeek && ok;
    return `<div class="rack">${rack(X.filled(total))}<p class="rackline"><b>${X.countLine(total)}</b><span>${st.now ? `${st.now}-week streak` : `${st.thisWeek} of ${S.sessionsPerWeek} this week`}</span></p></div>
      <h1>${goal ? goal.title : past ? `Week ${S.easyWeekTo} is done.` : ok ? 'Session done.' : 'Saved.'}</h1>
      <p>${goal ? goal.text : past ? 'Weeks 3 and 4 are behind you. This is further than the times before.' : ok ? `${mins} minutes, ${nSets(E.setCount(s))}.${s.mode === 'short' ? ' Short sessions count in full.' : ''}` : `${nSets(E.setCount(s))} saved in your history. A session counts towards 16 from ${S.minSetsToCount} sets.`}</p>
      ${recs.length ? `<div class="section"><h2>New records</h2><ul class="lifts">${recs.map(r => `<li><p class="row"><b>${esc(info(r.ex).name)}</b><span class="num">${amount(r)}</span></p><p class="small soft">${r.kind === 'weight' ? 'Heaviest weight so far' : r.kg ? `Most reps at ${r.kg} kg` : 'Most reps so far'}</p></li>`).join('')}</ul></div>` : ''}
      <div class="section"><h2>Next</h2><p>${esc(plan().workouts[nx.workout].name)}, ${fmtDay(nx.date)}.</p>
      <button class="plain" data-act="later" data-key="${esc(nx.workout)}">Pick another day</button></div>
      <div class="go"><button class="big" data-act="tab" data-tab="today">Done</button></div>`;
  }

  // ---- plan ----
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  function viewPlan() {
    const p = plan(), S = settings(), up = E.upcoming(sessions(), today(), p, S, moves()), seen = new Set();
    return `<div class="page stack"><h1>Plan</h1>
      <div class="section"><h2>Coming up</h2><ul class="lifts">${up.map(x => { const first = !seen.has(x.workout); seen.add(x.workout); return `<li class="split"><span><b>${esc(p.workouts[x.workout].name)}</b><span class="small soft">${fmtDay(x.date)}${x.moved && first ? ', moved by you' : x.backup ? ', backup day' : ''}</span></span>${first ? `<button class="mini" data-act="ask-move" data-key="${esc(x.workout)}">Move</button>` : ''}</li>`; }).join('')}</ul><p class="small soft">Tuesdays and Fridays are never planned. An easy run or short workout on Saturday is a bonus, never a must.</p></div>
      ${p.order.map(k => { const w = p.workouts[k], full = E.build(k, 'full', [], today(), p, { ...S, fullMinutes: 999, easyWeekFrom: 99, easyWeekTo: 0 }), m = E.minutes(full, 'full', S); return `<div class="section"><h2>${esc(w.name)}</h2><button class="plain" style="padding-top:0" data-act="ask-day" data-key="${esc(k)}">Usually on ${DAYS[w.day ?? E.mainDays(p)[p.order.indexOf(k)]]}</button>
        <ul class="lifts">${w.items.map((it, i) => `<li class="split"><button class="grow" data-act="ask-item" data-key="${esc(k)}" data-i="${i}"><b>${esc(info(it.ex).name)}</b><span class="small soft">${i < S.shortExercises ? 'Also in the short version' : it.pair ? 'Alternates with its partner' : ''}</span></button><button class="mini sq" data-act="sets" data-key="${esc(k)}" data-i="${i}" data-n="-1" aria-label="One set less">−</button><span class="num">${it.sets} sets</span><button class="mini sq" data-act="sets" data-key="${esc(k)}" data-i="${i}" data-n="1" aria-label="One set more">+</button></li>`).join('')}</ul>
        <p class="small soft">About ${m} minutes.${m > S.fullMinutes ? ` More than ${S.fullMinutes}, so the last exercises are shortened when you start.` : ''} Tap an exercise to move, swap or remove it.</p>
        <button class="plain" data-act="ask-add" data-key="${esc(k)}">Add an exercise</button></div>`; }).join('')}
      <div class="section"><h2>Change the whole plan</h2>${planLog().length ? '<button class="second" data-act="undo-plan">Undo the last change</button>' : ''}<button class="second" data-act="gen">Build a new plan</button>${JSON.stringify(p.workouts) !== JSON.stringify(DEFAULT_PLAN.workouts) ? '<button class="plain" data-act="first-plan">Go back to the starting plan</button>' : ''}<p class="small soft">Changing the plan never touches your history.</p></div></div>`;
  }
  const GOALS = { muscle: 'Build muscle', strength: 'Get stronger', habit: 'Keep it going' };
  function viewGen() {
    const g = ui.gen, opt = (k, v, t, on, off) => `<button data-act="gen-set" data-k="${k}" data-v="${v}" aria-pressed="${on}" ${off ? 'disabled' : ''}>${t}</button>`;
    const near = d => g.days.some(x => x !== d && [1, 6].includes(Math.abs(x - d)));
    const p = g.days.length ? E.generate(g, LIB, NEEDS_BENCH, settings()) : null;
    return `<div class="page stack"><button class="plain" data-act="tab" data-tab="plan">Back to your plan</button><h1>Build a new plan</h1>
      <h2>Goal</h2><div class="opts">${Object.entries(GOALS).map(([k, t]) => opt('goal', k, t, g.goal === k)).join('')}</div>
      <h2>Days</h2><div class="opts">${[0, 2, 3, 5, 6].map(d => opt('day', d, DAYS[d], g.days.includes(d), !g.days.includes(d) && (near(d) || g.days.length > 2))).join('')}</div><p class="small soft">Up to 3, with a day of rest in between.</p>
      <h2>Time</h2><div class="opts">${[15, 30, 45].map(t => opt('time', t, t + ' min', g.time === t)).join('')}</div>
      <h2>Equipment</h2><div class="opts">${opt('bench', 1, 'Bench and dumbbells', g.bench)}${opt('bench', 0, 'Dumbbells only', !g.bench)}</div>
      <h2>Focus, up to two</h2><div class="opts">${Object.entries(GROUPS).map(([k, t]) => opt('focus', k, t, g.focus.includes(k), !g.focus.includes(k) && g.focus.length > 1)).join('')}</div>
      ${p ? `<div class="section"><h2>Your new plan</h2>${p.order.map(k => `<div><p><b>${p.workouts[k].name}</b>, ${DAYS[p.workouts[k].day]}</p><ul class="tips">${p.workouts[k].items.map(i => `<li>${esc(info(i.ex).name)}, ${i.sets} sets</li>`).join('')}</ul></div>`).join('')}<p class="small soft">Every workout covers the whole body. Your focus comes first. ${{ muscle: 'Mostly 3 sets each.', strength: 'More sets on the first two lifts.', habit: '2 sets each, so it is easy to finish.' }[g.goal]}</p><button class="big" data-act="gen-use">Use this plan</button><p class="small soft">You can edit it afterwards, or undo it.</p></div>` : '<p class="soft">Pick at least one day.</p>'}</div>`;
  }

  // ---- graph ----
  function chart(ex) {
    const all = E.series(ex, sessions()), a = all.slice(-30);
    if (!a.length) return '';
    const head = '<h2>Progress</h2>';
    if (a.length < 2) return `<div class="section">${head}<p class="soft">Your graph starts after the second time you do this one.</p></div>`;
    const W = 340, H = 170, L = 36, R = 14, T = 14, B = 26, ys = a.map(p => p.score), t0 = Date.parse(a[0].date), t1 = Date.parse(a[a.length - 1].date);
    const span = Math.max(4, (Math.max(...ys) - Math.min(...ys)) * 1.3), step = [1, 2, 5, 10, 20].find(k => span / k <= 4) || 20, lo = Math.max(0, Math.floor((Math.min(...ys) - span * .1) / step) * step), hi = Math.ceil((Math.max(...ys) + span * .05) / step) * step;
    const x = p => t1 === t0 ? W / 2 : L + 8 + (Date.parse(p.date) - t0) / (t1 - t0) * (W - L - R - 16), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const i = ui.pt != null && a[ui.pt] ? ui.pt : a.length - 1, s = a[i], short = d => fmtDay(d, { day: 'numeric', month: 'short' }), ticks = []; for (let v = lo; v <= hi; v += step) ticks.push(v);
    const mid = j => j <= 0 ? L : j >= a.length ? W : (x(a[j - 1]) + x(a[j])) / 2;
    return `<div class="section">${head}<p>${short(s.date)}: <b>${amount(s)}</b></p>
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="Best set over time">${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#dccfb2"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
      <text x="${x(a[0])}" y="${H - 6}" text-anchor="start">${short(a[0].date)}</text><text x="${x(a[a.length - 1])}" y="${H - 6}" text-anchor="end">${short(a[a.length - 1].date)}</text>
      <line x1="${x(s)}" x2="${x(s)}" y1="${T}" y2="${H - B}" stroke="#8a7f68"/><polyline points="${a.map(p => `${x(p).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ')}" fill="none" stroke="#1d4f91" stroke-width="2" stroke-linejoin="round"/>
      ${a.map((p, j) => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.score).toFixed(1)}" r="${j === i ? 6 : 4}" fill="#1d4f91" stroke="#fbf4e3" stroke-width="2"/>`).join('')}
      ${a.map((p, j) => `<rect x="${mid(j).toFixed(1)}" y="0" width="${Math.max(1, mid(j + 1) - mid(j)).toFixed(1)}" height="${H}" fill="transparent" data-act="pt" data-i="${j}"/>`).join('')}</svg>
      <p class="small soft">${E.isBody(ex) ? 'Reps in your best set each time.' : 'Your best set each time, weight and reps combined into one number, so both more reps and more weight move the line up.'}${easier().from ? ' Easier weeks are left out.' : ''}</p>
      <details><summary>All numbers</summary><ul class="lifts">${all.slice().reverse().map(p => `<li><p class="row"><span>${fmtDay(p.date, { day: 'numeric', month: 'long', year: 'numeric' })}</span><span class="num">${amount(p)}</span></p></li>`).join('')}</ul></details></div>`;
  }

  // ---- exercises ----
  const planUse = ex => plan().order.filter(k => plan().workouts[k].items.some(i => i.ex === ex));
  function viewLibrary() {
    return `<div class="page stack"><h1>Exercises</h1><p class="soft">Everything here works with your bench and dumbbells, or nothing at all.</p>${Object.entries(GROUPS).map(([g, t]) => `<div class="section"><h2>${t}</h2><div>${Object.keys(LIB).filter(k => LIB[k].group === g).map(k => `<button class="card" data-act="show" data-ex="${k}">${Figure.thumb(k)}<span><b>${esc(info(k).name)}</b><span class="small soft">${planUse(k).length ? `In ${planUse(k).map(w => plan().workouts[w].name).map(esc).join(' and ')}` : esc(LIB[k].why)}</span></span></button>`).join('')}</div></div>`).join('')}</div>`;
  }
  function viewExercise(ex) {
    const x = info(ex), l = LIB[ex], act = ui.from === 'workout' && active(), use = planUse(ex), last = E.perfs(ex, sessions()).pop();
    const list = a => `<ul class="tips">${a.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
    return `<div class="stage">${still.matches && ui.fig === 'move' ? `<div class="two">${fig(ex, 0)}${fig(ex, 1)}</div>` : Figure.live(ex, ui.fig, true, esc(x.name))}<p class="hint">Drag to turn</p></div>
      <div class="seg" role="group" aria-label="Picture">${[['move', still.matches ? 'Both' : 'Moving'], ['0', 'Start'], ['1', 'End']].map(([v, t]) => `<button data-act="fig" data-v="${v}" aria-pressed="${String(ui.fig) === v}">${t}</button>`).join('')}</div>
      <div class="stack"><button class="plain" data-act="back">Back</button><h1>${esc(x.name)}</h1><p>${esc(l.main.join(', '))}${l.also.length ? `<span class="soft">, also ${esc(l.also.join(', ').toLowerCase())}</span>` : ''}</p>
      ${hurts(ex) ? `<div class="note"><p><b>You reported pain here.</b> Nothing goes up until you say it feels fine. If it is severe or keeps coming back, see a doctor or physiotherapist.</p><button class="plain" data-act="fine" data-ex="${esc(ex)}">It feels fine again</button></div>` : ''}
      ${last ? `<p>Last time: <b>${esc(setsText(last.sets))}</b></p>` : ''}${act ? '' : chart(ex)}
      <div class="section">${X.noteLine(ex)}${X.noteAdd(ex)}</div>
      <div class="section"><h2>Setup</h2><p>${esc(l.setup)}</p></div><div class="section"><h2>Do this</h2>${list(l.cues)}</div><div class="section"><h2>Common mistakes</h2>${list(l.mistakes)}</div>
      <div class="section"><h2>Easier</h2><p>${esc(l.easier)}</p></div><div class="section"><h2>Harder</h2><p>${esc(l.harder)}</p></div>
      ${use.length && !act ? `<button class="second" data-act="ask-swap-plan" data-ex="${esc(ex)}" data-key="${esc(use[0])}">Swap it in ${esc(plan().workouts[use[0]].name)}</button>` : ''}</div>
      ${act ? `<div class="dock"><div>${dockRest(act)}<button class="big" data-act="back">Back to workout</button></div></div>` : ''}`;
  }

  // ---- runs ----
  const mmss = m => clock(Math.round(m * 60));
  const FELT = [['easy', 'Easy'], ['good', 'Good'], ['hard', 'Hard']];
  function viewRun() {
    const r = ui.run, last = E.runs(sessions()).filter(x => x.id !== r.id).pop();
    const field = (k, l, ph, m) => `<label class="field"><span>${l}</span><input data-run="${k}" type="text" inputmode="${m}" autocomplete="off" placeholder="${ph}" value="${esc(r[k])}"></label>`;
    return `<div class="page stack"><button class="plain" data-act="run-back">Back</button><h1>${r.id ? 'Edit run' : 'Log a run'}</h1>
      <div class="pair">${field('km', 'Distance, km', '5', 'decimal')}${field('min', 'Time, minutes', '30', 'text')}</div>
      <p class="small soft">Time can also be written as 28:30.</p>
      <h2>How hard did it feel?</h2><div class="rate" style="margin:0">${FELT.map(([v, l]) => `<button data-act="run-felt" data-v="${v}" aria-pressed="${r.felt === v}">${l}</button>`).join('')}</div>
      <label class="field"><span>Day</span><input data-run="date" type="date" max="${today()}" value="${esc(r.date)}"></label>
      ${r.err ? `<p class="alert">${esc(r.err)}</p>` : ''}<button class="big" data-act="run-save">Save run</button>
      ${last ? `<p class="soft">Last run: ${last.km} km in ${mmss(last.min)}, ${E.pace(last)} per km.</p>` : ''}
      <p class="small soft">Runs are a bonus. They show in your week and history, but the 16 sessions and the streak count strength workouts only.</p>
      ${r.id ? `<button class="plain danger" data-act="remove" data-id="${esc(r.id)}">Remove this run</button>` : ''}</div>`;
  }
  function saveRun() {
    const r = ui.run, num = t => +String(t).trim().replace(',', '.'), t = String(r.min).trim().match(/^(\d+)[:.](\d\d)$/), km = Math.round(num(r.km) * 100) / 100, min = t && String(r.min).includes(':') ? +t[1] + t[2] / 60 : num(r.min);
    r.err = !(km >= .1 && km <= 200) ? 'Fill in the distance in km, for example 5 or 4,2.' : !(min >= 1 && min <= 1500) ? 'Fill in the time in minutes, for example 30 or 28:30.' : !/^\d{4}-\d\d-\d\d$/.test(r.date) || r.date > today() ? 'Pick a day that is not in the future.' : '';
    if (r.err) return render();
    const longest = Math.max(0, ...E.runs(sessions()).filter(x => x.id !== r.id).map(x => x.km)), now = new Date().toISOString();
    if (r.id) edit(r.id, x => Object.assign(x, { km, min, felt: r.felt, date: r.date }));
    else { const id = r.date + '-' + Math.random().toString(36).slice(2, 9); save({ id, type: 'run', status: 'done', date: r.date, startedAt: now, endedAt: now, km, min, felt: r.felt, entries: [] }); }
    ui.view = null; ui.run = null; scrollTo(0, 0); render(); toast(longest && km > longest ? 'Saved. Your longest run so far' : 'Run saved');
  }

  // ---- muscles ----
  const SHADE = [[0, '#fffbf1', '0'], [.5, '#c3d3e8', 'up to 3'], [3.5, '#8dabd3', '4 to 7'], [7.5, '#4c7ab8', '8 to 11'], [11.5, '#1d4f91', '12 or more']];
  const shade = n => SHADE.findLast(x => n >= x[0])[1], half = n => String(n).replace('.5', '½').replace(/^0½/, '½');
  function viewMuscles() {
    const S = settings(), d = today(), m = E.muscles(sessions(), d, LIB, S), by = Object.fromEntries(m.list.map(x => [x.id, x])), ago = x => { const n = E.daysBetween(x, d); return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
    return `<div class="page stack"><button class="plain" data-act="tab" data-tab="history">Back to history</button><h1>Muscles ${m.past ? 'last' : 'this'} week</h1><p class="soft">Hard sets, Monday to Sunday. A set counts as a half for muscles that only help.</p>
      ${Figure.map(Object.fromEntries(m.list.map(x => [x.id, shade(x.sets)])), 'aria-label="Body from the front and the back. Drag to turn. The same numbers are in the list below."')}<p class="hint">Front and back. Drag to turn</p>
      <div class="key">${SHADE.map(([, c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>
      ${m.low.length ? `<div class="note"><p><b>Little work in the last two weeks:</b> ${m.low.map(x => x.name.toLowerCase()).join(', ')}.</p>${m.low.slice(0, 2).map(x => x.ex ? `<button class="plain" data-act="show" data-ex="${x.ex}">See ${esc(info(x.ex).name.toLowerCase())}</button>` : '').join('<br>')}<p class="small soft">Only worth fixing if you want to. Add one from the Plan tab.</p></div>` : ''}
      <ul class="lifts">${m.list.slice().sort((a, b) => b.sets - a.sets).map(x => `<li><p class="row"><b>${esc(x.name)}</b><span class="num">${half(x.sets)} set${x.sets > 1 || !x.sets ? 's' : ''}</span></p><p class="small soft">${x.last ? `Trained ${ago(x.last)}. ${x.ready ? 'Probably recovered' : 'Probably still recovering'}` : x.two ? 'Only as a helper so far' : 'Not trained yet'}</p></li>`).join('')}</ul>
      <p class="small soft">Recovery is an estimate from the days since you trained, nothing more. How you feel is a better guide.</p></div>`;
  }

  // ---- history ----
  function viewHistory() {
    const all = sessions(), done = [...E.doneSessions(all), ...E.runs(all)].sort((a, b) => a.date + a.startedAt < b.date + b.startedAt ? 1 : -1), gone = all.filter(s => s.deletedAt);
    return `<div class="page stack"><h1>History</h1><div class="pair"><button class="second" data-act="month">Your month</button><button class="second" data-act="muscles">Muscle map</button></div>
      ${done.length ? `<div>${done.map(s => s.type === 'run' ? `<button class="log" data-act="run-edit" data-id="${esc(s.id)}"><b>Run, ${s.km} km</b><span class="soft small">${esc(fmtDay(s.date))}, ${mmss(s.min)}, ${E.pace(s)} per km${s.felt ? ', felt ' + s.felt : ''}</span></button>` : `<button class="log" data-act="open" data-id="${esc(s.id)}"><b>${esc(wname(s))}${{ short: ', short', mid: ', medium' }[s.mode] || ''}</b><span class="soft small">${esc(fmtDay(s.date))}, ${nSets(E.setCount(s))}</span></button>`).join('')}</div>` : `<p class="soft">Your finished workouts will be listed here, with every set.</p>`}
      <button class="plain" data-act="forgot">Add a workout you forgot</button>
      ${gone.length ? `<details><summary>Removed (${gone.length})</summary>${gone.map(s => `<p>${s.type === 'run' ? 'Run' : esc(wname(s))}, ${esc(fmtDay(s.date))} <button class="plain" data-act="restore" data-id="${esc(s.id)}">Bring back</button></p>`).join('')}</details>` : ''}</div>`;
  }
  function viewDetail(s) {
    return `<div class="page stack"><button class="plain" data-act="tab" data-tab="history">Back to history</button><h1>${esc(wname(s))}</h1><p class="soft">${esc(fmtDay(s.date))}. Tap a set to correct it.</p>
      ${X.laterNote(s)}
      ${s.entries.filter(e => e.sets.length).map(e => { const i = s.entries.indexOf(e); return `<div><h2>${esc(info(e.ex).name)}</h2><p class="small soft">${{ easy: 'Easy', good: 'Good', hard: 'Too hard' }[e.rating] || ''}</p><div class="chips">${e.sets.map((x, j) => chip(s, i, j)).join('')}</div></div>`; }).join('')}
      <button class="plain danger" data-act="remove" data-id="${esc(s.id)}">Remove this workout</button></div>`;
  }

  // ---- settings ----
  const NUMBERS = [
    ['Rest', [['restLong', 'Big lifts, seconds', 15, 30, 300], ['restShort', 'Small lifts, seconds', 15, 15, 300], ['restPair', 'Between paired exercises', 5, 0, 120], ['restShortVersion', 'Longest rest in the short version', 15, 15, 180]]],
    ['Reps before the next weight', [['ceilLight', 'Up to 8 kg', 1, 8, 30], ['ceilMid', '10 to 14 kg', 1, 8, 30], ['ceilHeavy', '16 kg and up', 1, 6, 30], ['ceilBody', 'Without weight', 1, 8, 60], ['afterJumpReps', 'Fine right after moving up', 1, 3, 12]]],
    ['After a break', [['comebackDays1', 'Days off before it gets lighter', 1, 7, 60], ['comebackPct1', 'Percent lighter', 5, 0, 50], ['comebackDays2', 'Days off for the bigger step', 1, 14, 120], ['comebackPct2', 'Percent lighter, bigger step', 5, 0, 60]]],
    ['Easier week', [['dropLifts', 'Suggest after this many exercises drop twice', 1, 1, 10], ['easierAfterWeeks', 'Suggest after steady weeks', 1, 4, 26]]],
    ['Streak', [['spareEvery', 'Full weeks that earn a week off, 0 for never', 1, 0, 12], ['spareMax', 'Weeks off you can save up', 1, 0, 6]]],
    ['Warm-up and standing still', [['warmFrom', 'Light set first from this weight, kg', 2, 10, 32], ['stuckAfter', 'Suggest a change after sessions without progress', 1, 3, 12]]],
    ['Muscles', [['muscleMin', 'Point out fewer sets a week than', 1, 0, 10]]],
    ['Goal', [['goalSessions', 'Sessions', 1, 4, 200], ['sessionsPerWeek', 'Sessions for a full week', 1, 1, 6]]],
  ];
  const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const alertsOff = () => !Phone.on || Phone.alerts === 'on' ? '' : Phone.alerts === 'off' ? '<p class="alert">Alerts are turned off for this app, so a locked phone stays quiet.</p><button class="second" data-act="alerts-settings">Open iPhone Settings</button>' : Phone.alerts === 'undecided' ? '<button class="second" data-act="alerts">Allow alerts</button>' : '';
  function viewReminders(S) {
    const nx = reminderList()[0];
    return `<div class="section"><h2>Workout reminders</h2><p class="soft">On the days in your plan, and only if you haven't trained yet. Never on Tuesday or Friday.</p><button class="second" data-act="remind">Reminders are ${S.remind ? 'on' : 'off'}</button>
      ${S.remind ? `<div><div class="setting"><span>Time</span><button data-act="remind-at" data-n="-15" aria-label="15 minutes earlier">−</button><b>${hhmm(S.remindAt)}</b><button data-act="remind-at" data-n="15" aria-label="15 minutes later">+</button></div></div>${nx && Phone.alerts === 'on' ? `<p class="small soft">Next: ${fmtDay(nx.id)} at ${hhmm(S.remindAt)}, ${esc(nx.title)}.</p>` : ''}` : ''}</div>`;
  }
  function viewSettings() {
    const S = settings(), st = Store.status();
    const text = Phone.on && st !== 'risk' ? st === 'local' ? 'Your phone is not saving properly. Export a backup, then restart the app.' : 'Everything is saved on this phone only. Export a backup now and then, because deleting the app deletes your history.' : { cloud: 'Everything is saved on this phone and in your private online copy.', phone: 'Saved on this phone. The online copy is catching up.', local: 'Saved on this phone only. The online copy is not available right now.', risk: 'Not saved: this browser is blocking storage. Export a backup now.' }[st];
    return `<div class="page stack"><h1>Settings</h1><p class="${st === 'risk' ? 'alert' : 'note'}">${text}</p>
      <div class="section"><h2>Backup</h2><p class="soft">${(n => `${n} workout${n === 1 ? '' : 's'}`)(E.doneSessions(sessions()).length)}. Importing only adds or updates; it never erases.</p><button class="second" data-act="export">Export a backup</button><button class="second" data-act="import">Import a backup</button></div>
      <div class="section"><h2>Rest alert</h2><p class="soft">${Phone.on ? 'Three beeps when rest is over, also over music. With the phone locked you get an alert on the screen. If silent mode is on, a locked phone only vibrates.' : 'Three beeps when rest is over. If you hear nothing, turn off silent mode.'}</p>${alertsOff()}<button class="second" data-act="sound">Sound is ${S.sound ? 'on' : 'off'}</button><button class="plain" data-act="test-sound">Play the beeps</button></div>
      ${Phone.on ? viewReminders(S) : ''}
      <div class="section"><h2>Fewer weight changes</h2><p class="soft">Reorders the later exercises so you adjust the dumbbells less.</p><button class="second" data-act="few-changes">${S.fewChanges ? 'On' : 'Off'}</button></div>
      ${NUMBERS.map(([h, rows]) => `<div class="section"><h2>${h}</h2><div>${rows.map(([k, l, by, a, b]) => `<div class="setting"><span>${l}</span><button data-act="num" data-k="${k}" data-n="${-by}" aria-label="${l}, less">−</button><b>${S[k]}</b><button data-act="num" data-k="${k}" data-n="${by}" aria-label="${l}, more">+</button></div>`).join('')}</div></div>`).join('')}
      <button class="plain" data-act="reset-num">Use the original numbers</button>
      ${Phone.on ? '' : `<div class="section"><h2>On your iPhone</h2><ul class="tips"><li>The rest timer can't beep while the phone is locked. It keeps counting and is right when you unlock.</li><li>${lockState === 'yes' ? 'The app keeps your screen on during a workout.' : 'If the screen turns off mid-workout, set Settings, Display & Brightness, Auto-Lock to 5 minutes.'}</li><li>For an alert with the phone locked, tell Siri "set a timer for 90 seconds".</li><li>The app can't send reminders. Two repeating events in your calendar, Monday and Thursday, do that job well.</li></ul></div>`}</div>`;
  }

  // ---- sheets ----
  function viewSheet() {
    const k = ui.sheet; if (!k) return '';
    const wrap = h => `<div class="panel" role="dialog" aria-modal="true">${h}</div>`, close = '<button class="plain" data-act="close">Close</button>';
    const kgGrid = v => `<div class="grid">${LADDER.map(w => `<button data-act="set-kg" data-n="${w}" class="${w === v ? 'on' : ''}">${w}</button>`).join('')}</div>`;
    const repGrid = v => `<div class="grid">${Array.from({ length: 30 }, (_, i) => i + 1).map(w => `<button data-act="set-reps" data-n="${w}" class="${w === v ? 'on' : ''}">${w}</button>`).join('')}</div>`;
    if (X.sheets[k.type]) return wrap(X.sheets[k.type](k) + close);
    if (k.type === 'kg') return wrap(`<h2>Weight, kg</h2>${kgGrid(k.kg)}${close}`);
    if (k.type === 'reps') return wrap(`<h2>Reps</h2>${repGrid(k.reps)}${close}`);
    if (k.type === 'edit') return wrap(`<h2>Correct set ${k.s + 1}</h2>${k.kg ? dial('ekg', k.kg, 'kg') : ''}${dial('ereps', k.reps, 'reps')}<button class="big" data-act="save-set">Save</button><button class="plain danger" data-act="del-set">Delete this set</button>${close}`);
    if (k.type === 'swap') {
      const inUse = k.e != null ? active().entries.map(e => e.ex) : plan().workouts[k.key].items.map(i => i.ex), name = info(k.ex).name.toLowerCase();
      if (k.to) return wrap(`<h2>${esc(info(k.to).name)} instead of ${esc(name)}</h2>${k.e != null ? '<button class="big" data-act="swap-today">Just today</button>' : ''}<button class="${k.e != null ? 'second' : 'big'}" data-act="swap-always">${k.e != null ? 'From now on' : 'Change my plan'}</button><p class="soft small">Your history for both is kept.</p><button class="plain" data-act="swap-to" data-ex="">Other choices</button>`);
      return wrap(`<h2>Same muscles as ${esc(name)}</h2>${E.alternatives(k.ex, inUse, LIB).length ? '' : '<p class="soft">Nothing else here trains the same muscles.</p>'}<div>${E.alternatives(k.ex, inUse, LIB, k.all ? 20 : 3).map(a => `<button class="card" data-act="swap-to" data-ex="${a}">${Figure.thumb(a)}<span><b>${esc(info(a).name)}</b><span class="small soft">${esc(LIB[a].why)}${hurts(a) ? ' You reported pain here.' : ''}</span></span></button>`).join('')}</div>${!k.all && E.alternatives(k.ex, inUse, LIB, 20).length > 3 ? '<button class="plain" data-act="swap-all">Show more</button>' : ''}${close}`);
    }
    if (k.type === 'move') { const name = plan().workouts[k.key].name; return wrap(`<h2>Move ${esc(name)} to</h2><div class="stack">${E.moveDays(sessions(), today(), plan(), settings(), moves(), k.key).map(x => `<button class="second" data-act="move" data-key="${esc(k.key)}" data-to="${x.date}">${fmtDay(x.date)}${x.close ? '<br><span class="small">Next to another session, so take it easy</span>' : ''}</button>`).join('')}</div>${moves()[k.key] ? `<button class="plain" data-act="unmove" data-key="${esc(k.key)}">Back to the planned day</button>` : ''}${close}`); }
    if (k.type === 'day') return wrap(`<h2>${esc(plan().workouts[k.key].name)} is usually on</h2><div class="opts">${[0, 2, 3, 5, 6].map(d => { const taken = plan().order.some(o => o !== k.key && [0, 1, 6].includes(Math.abs((plan().workouts[o].day ?? 0) - d))); return `<button data-act="day" data-key="${esc(k.key)}" data-n="${d}" aria-pressed="${plan().workouts[k.key].day === d}" ${taken ? 'disabled' : ''}>${DAYS[d]}</button>`; }).join('')}</div><p class="small soft">Greyed out days are too close to another workout.</p>${close}`);
    if (k.type === 'item') { const items = plan().workouts[k.key].items, it = items[k.i], b = (a, t, c = 'second') => `<button class="${c}" data-act="item" data-do="${a}">${t}</button>`; return wrap(`<h2>${esc(info(it.ex).name)}</h2>${E.moveItem(items, k.i, -1) !== items ? b('up', 'Move up') : ''}${E.moveItem(items, k.i, 1) !== items ? b('down', 'Move down') : ''}${b('swap', 'Swap for another')}${it.pair ? b('unpair', 'Stop alternating') : k.i < items.length - 1 && !items[k.i + 1].pair ? b('pair', `Alternate with ${esc(info(items[k.i + 1].ex).name.toLowerCase())}`) : ''}${b('show', 'How to do it')}${items.length > 1 ? b('remove', 'Remove from the plan', 'plain danger') : ''}${close}`); }
    if (k.type === 'add') { const use = plan().workouts[k.key].items.map(i => i.ex); return wrap(`<h2>Add to ${esc(plan().workouts[k.key].name)}</h2>${Object.entries(GROUPS).map(([g, t]) => { const l = Object.keys(LIB).filter(x => LIB[x].group === g && !use.includes(x)); return l.length ? `<div><p class="soft">${t}</p>${l.map(x => `<button class="card" data-act="add" data-ex="${x}">${Figure.thumb(x)}<b>${esc(info(x).name)}</b></button>`).join('')}</div>` : ''; }).join('')}${close}`); }
    if (k.type === 'pain') return wrap(`<h2>Stop ${esc(info(active().entries[k.e].ex).name.toLowerCase())} for now</h2><p>The app won't suggest more weight or reps for it until you say it feels fine.</p><p class="note"><b>See a doctor or physiotherapist</b> if the pain is severe, or if it doesn't go away.</p><button class="big" data-act="pain-swap">Swap to another exercise</button><button class="second" data-act="pain-skip">Skip it today</button><button class="second" data-act="pain-go">I'll go on, lighter</button><button class="plain" data-act="close">Close, nothing hurts</button>`);
    if (k.type === 'finish') { const s = active(), n = s ? E.setCount(s) : 0; return wrap(`<h2>${n ? `Finish with ${nSets(n)}?` : 'Nothing logged yet'}</h2><p class="soft">${n ? 'Everything you logged is kept.' : 'You can cancel and start whenever you like.'}</p>${n ? '<button class="big" data-act="finish">Finish workout</button>' : '<button class="big" data-act="cancel">Cancel this workout</button>'}<button class="second" data-act="close">Keep going</button>`); }
    if (k.type === 'export') return wrap(`<h2>Your backup</h2><p class="soft">Copy this text and save it in Notes or a file.</p><textarea id="backup" readonly>${esc(k.text)}</textarea><button class="big" data-act="copy">Copy</button>${close}`);
    if (k.type === 'import') return wrap(`<h2>Import a backup</h2>${k.r ? `<p>${k.r.add.length} new and ${k.r.newer.length} newer items will be added. ${k.r.same.length} are already here.${k.r.bad.length ? ` <b>${k.r.bad.length} are damaged and will be left out.</b>` : ''}</p>${k.r.add.length + k.r.newer.length ? '<button class="big" data-act="do-import">Import</button>' : ''}` : `<label class="second" style="display:grid;place-items:center">Choose a file<input id="file" type="file" accept=".json,application/json,text/plain" style="position:absolute;opacity:0;width:1px;height:1px"></label><p class="soft">Or paste the backup text:</p><textarea id="paste"></textarea><button class="second" data-act="read-paste">Read the text</button>`}${k.err ? `<p class="alert">${esc(k.err)}</p>` : ''}${close}`);
    return '';
  }

  // ---- render ----
  function render() {
    const act = active(); let h;
    if (ui.view === 'workout' && !act) ui.view = null;
    if (!Store.loaded && !Store.hasLocal && !ui.waited) h = '<p class="loading">Getting your history…</p>';
    else if (ui.view === 'exercise') h = viewExercise(ui.ex);
    else if (ui.view === 'gen') h = viewGen();
    else if (ui.view === 'run' && ui.run) h = viewRun();
    else if (ui.view === 'month') h = X.viewMonth();
    else if (ui.view === 'muscles') h = viewMuscles();
    else if (ui.view === 'workout') h = viewWorkout(act);
    else if (ui.view === 'finish') h = viewFinish(Store.get('sessions/' + ui.id));
    else if (ui.view === 'detail') h = viewDetail(Store.get('sessions/' + ui.id));
    else h = { today: viewToday, plan: viewPlan, library: viewLibrary, history: viewHistory, settings: viewSettings }[ui.tab]();
    if (h !== render.h) $('app').innerHTML = render.h = h;
    document.body.classList.toggle('working', ui.view === 'workout' || (ui.view === 'exercise' && ui.from === 'workout'));
    const n = [['today', 'Today'], ['plan', 'Plan'], ['library', 'Exercises'], ['history', 'History'], ['settings', 'Settings']].map(([k, l]) => `<button data-act="tab" data-tab="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${l}</button>`).join('');
    if (n !== render.n) $('nav').innerHTML = render.n = n;
    const sh = viewSheet(); if (sh !== render.sh) $('sheet').innerHTML = render.sh = sh;
    tick();
  }
  const sheet = s => { ui.sheet = s; render(); };
  function draft(f) { const s = active(), cur = E.current(s.entries, ui.focus), d = { ...draftFor(s, cur) }; f(d); edit(s.id, x => x.draft = d); }
  async function exportBackup() {
    const text = JSON.stringify(Store.exportAll(), null, 1), name = `training-backup-${today()}.json`;
    if (Phone.on) { try { if (await Phone.call('share', { file: name, text })) toast('Backup saved'); return; } catch { return sheet({ type: 'export', text }); } }
    let dl = null; try { dl = window.claude && window.claude.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(r, 3000, null))]) : null; } catch { }
    if (dl) { try { await dl.save({ filename: name, data: text }); toast('Backup saved'); return; } catch { } }
    sheet({ type: 'export', text });
  }
  const stepKg = (kg, n) => n > 0 ? E.up(kg) : E.down(kg);
  const readText = t => { try { sheet({ type: 'import', r: Store.readBackup(t) }); } catch (e) { sheet({ type: 'import', err: e.message }); } };

  const hurt = e => { const s = active(); setPain(s.entries[e].ex, true); edit(s.id, x => x.entries[e].pain = true); };
  function swapNow(k) {
    ui.sheet = null; ui.focus = null;
    edit(active().id, s => { const cur = s.entries[k.e], done = cur.sets.length; s.entries = E.swapEntry(s.entries, k.e, k.to, sessions(), today(), settings(), pain()); s.draft = null; if (done) ui.focus = k.e + 1; });
    scrollTo(0, 0); render(); toast('Swapped');
  }
  const ACT = {
    tab: d => { ui.tab = d.tab; ui.view = null; ui.pick = null; scrollTo(0, 0); render(); },
    pick: d => { ui.pick = d.key; scrollTo(0, 0); render(); },
    start: d => active() ? ACT.resume() : start(d.key, d.mode),
    resume: () => { wakeAudio(); stayAwake(); ui.view = 'workout'; render(); },
    leave: () => { ui.view = null; ui.tab = 'today'; render(); },
    warm: () => { edit(active().id, s => s.warm = true); scrollTo(0, 0); },
    log: () => log(active()),
    kg: d => draft(x => x.kg = stepKg(x.kg, +d.n)),
    ekg: d => sheet({ ...ui.sheet, kg: stepKg(ui.sheet.kg, +d.n) }),
    ereps: d => sheet({ ...ui.sheet, reps: Math.max(1, Math.min(60, ui.sheet.reps + +d.n)) }),
    reps: d => draft(x => { x.reps = Math.max(1, Math.min(60, x.reps + +d.n)); }),
    'open-kg': () => { const s = active(); sheet({ type: 'kg', kg: draftFor(s, E.current(s.entries, ui.focus)).kg }); },
    'open-reps': () => { const s = active(); sheet({ type: 'reps', reps: draftFor(s, E.current(s.entries, ui.focus)).reps }); },
    'set-kg': d => { ui.sheet = null; draft(x => x.kg = +d.n); },
    'set-reps': d => { ui.sheet = null; draft(x => x.reps = +d.n); },
    'edit-set': d => { const x = Store.get('sessions/' + d.id).entries[d.e].sets[d.s]; sheet({ type: 'edit', id: d.id, e: +d.e, s: +d.s, kg: x.kg, reps: x.reps }); },
    'save-set': () => { const k = ui.sheet; ui.sheet = null; edit(k.id, s => Object.assign(s.entries[k.e].sets[k.s], { kg: k.kg, reps: k.reps })); toast('Saved'); },
    'del-set': () => { const k = ui.sheet; ui.sheet = null; edit(k.id, s => { s.entries[k.e].sets.splice(k.s, 1); s.draft = null; }); },
    rate: d => edit(active().id, s => s.entries[d.e].rating = d.v),
    'no-rate': () => edit(active().id, s => toRate(s).forEach(i => s.entries[i].noRate = true)),
    'add-set': d => { ui.focus = +d.e; edit(active().id, s => { const e = s.entries[d.e]; e.extra = E.planned(e) - e.target.sets.length + 1; }); },
    skip: d => { ui.focus = null; edit(active().id, s => { const e = s.entries[d.e]; if (e.sets.length) e.cut = e.noRate = true; else e.skipped = true; s.draft = null; }); scrollTo(0, 0); },
    unskip: d => { ui.focus = +d.e; edit(active().id, s => s.entries[d.e].skipped = false); scrollTo(0, 0); },
    jump: d => { ui.focus = +d.e; scrollTo(0, 0); render(); },
    rest: d => edit(active().id, s => { s.rest.endsAt = Math.max(Date.now(), s.rest.endsAt) + d.n * 1000; s.rest.total = Math.max(15, s.rest.total + +d.n); }),
    'rest-skip': () => edit(active().id, s => s.rest = null),
    show: d => { if (!LIB[d.ex]) return; ui.from = ui.view; ui.ex = d.ex; ui.view = 'exercise'; ui.fig = 'move'; ui.pt = null; ui.y = scrollY; render(); scrollTo(0, 0); },
    back: () => { ui.view = ui.from; render(); scrollTo(0, ui.y || 0); },
    fig: d => { ui.fig = d.v === 'move' ? 'move' : +d.v; render(); },
    fine: d => { setPain(d.ex, false); const s = active(), i = s ? s.entries.findIndex(e => e.ex === d.ex && !e.sets.length) : -1; if (i >= 0) edit(s.id, x => { x.entries[i].target = E.suggest(d.ex, sessions(), today(), x.entries[i].target.sets.length, settings()); x.draft = null; }); toast('Good to hear'); },
    'ask-swap': d => sheet({ type: 'swap', e: +d.e, ex: active().entries[d.e].ex, key: active().workout }),
    'ask-swap-plan': d => sheet({ type: 'swap', e: null, ex: d.ex, key: d.key }),
    'swap-to': d => sheet({ ...ui.sheet, to: d.ex || null }),
    'swap-all': () => sheet({ ...ui.sheet, all: true }),
    'swap-today': () => swapNow(ui.sheet),
    'swap-always': () => { const k = ui.sheet; setPlan(E.swapPlan(plan(), k.key, k.ex, k.to)); if (k.e != null) swapNow(k); else { ui.sheet = null; if (!k.stay) ui.ex = k.to; render(); toast('Your plan is changed'); } },
    pt: d => { ui.pt = +d.i; render(); },
    run: () => { ui.run = { km: '', min: '', felt: 'easy', date: today(), from: ui.tab }; ui.view = 'run'; scrollTo(0, 0); render(); },
    'run-edit': d => { const r = Store.get('sessions/' + d.id); ui.run = { id: r.id, km: String(r.km), min: r.min % 1 ? mmss(r.min) : String(r.min), felt: r.felt, date: r.date }; ui.view = 'run'; scrollTo(0, 0); render(); },
    'run-back': () => { ui.view = ui.run = null; render(); },
    'run-felt': d => { ui.run.felt = d.v; render(); },
    'run-save': saveRun,
    muscles: () => { ui.view = 'muscles'; scrollTo(0, 0); render(); },
    'easier-yes': () => { Store.put('meta/easier', { ...easier(), from: today() }); toast('This week is lighter'); },
    'easier-no': () => Store.put('meta/easier', { ...easier(), no: today() }),
    'easier-end': () => { Store.put('meta/easier', { from: E.addDays(today(), -7), no: today() }); toast('Back to normal'); },
    'my-order': () => { Store.put('meta/settings', { ...Store.get('meta/settings'), fewChanges: 0 }); toast('Your order is used. Change it back in Settings'); },
    'few-changes': () => Store.put('meta/settings', { ...Store.get('meta/settings'), fewChanges: settings().fewChanges ? 0 : 1 }),
    'ask-move': d => sheet({ type: 'move', key: d.key }),
    move: d => { ui.sheet = null; Store.put('meta/moves', { ...moves(), [d.key]: { to: d.to, at: new Date().toISOString() } }); toast(`Moved to ${fmtDay(d.to)}`); },
    unmove: d => { ui.sheet = null; const m = moves(); delete m[d.key]; Store.put('meta/moves', m); },
    'ask-day': d => sheet({ type: 'day', key: d.key }),
    day: d => { ui.sheet = null; editPlan(p => { p.workouts[d.key].day = +d.n; }); render(); },
    'ask-item': d => sheet({ type: 'item', key: d.key, i: +d.i }),
    'ask-add': d => sheet({ type: 'add', key: d.key }),
    add: d => { const k = ui.sheet; ui.sheet = null; editPlan(p => p.workouts[k.key].items.push({ ex: d.ex, sets: 3 })); toast('Added at the end'); },
    sets: d => editPlan(p => { const a = p.workouts[d.key].items, it = a[d.i], n = Math.max(1, Math.min(6, it.sets + +d.n)); a.forEach(x => { if (x === it || (it.pair && x.pair === it.pair)) x.sets = n; }); }),
    item: d => {
      const k = ui.sheet, it = plan().workouts[k.key].items[k.i]; ui.sheet = null;
      if (d.do === 'show') return ACT.show({ ex: it.ex });
      if (d.do === 'swap') return sheet({ type: 'swap', e: null, ex: it.ex, key: k.key, stay: true });
      editPlan(p => {
        const a = p.workouts[k.key].items, x = a[k.i], j = k.i + 1;
        if (d.do === 'up' || d.do === 'down') p.workouts[k.key].items = E.moveItem(a, k.i, d.do === 'up' ? -1 : 1);
        if (d.do === 'pair') { x.pair = a[j].pair = 'p' + Date.now().toString(36); a[j].sets = x.sets; }
        if (d.do === 'unpair' || d.do === 'remove') { const pr = x.pair; if (pr) a.forEach(y => { if (y.pair === pr) delete y.pair; }); }
        if (d.do === 'remove') a.splice(k.i, 1);
      });
      render();
    },
    'undo-plan': () => { const l = planLog(), last = l.pop(); Store.put('meta/plan', last.plan); Store.put('meta/planlog', { list: l }); toast('Undone'); },
    'first-plan': () => { setPlan(Store.clone(DEFAULT_PLAN)); toast('Starting plan is back'); },
    gen: () => { ui.gen = { goal: 'muscle', days: [0, 3], time: 45, bench: true, focus: [] }; ui.view = 'gen'; scrollTo(0, 0); render(); },
    'gen-set': d => { const g = ui.gen, flip = (a, v) => a.includes(v) ? a.filter(x => x !== v) : [...a, v]; if (d.k === 'day') g.days = flip(g.days, +d.v); else if (d.k === 'focus') g.focus = flip(g.focus, d.v); else if (d.k === 'time') g.time = +d.v; else if (d.k === 'bench') g.bench = d.v === '1'; else g.goal = d.v; render(); },
    'gen-use': () => { setPlan({ ...E.generate(ui.gen, LIB, NEEDS_BENCH, settings()), newAt: new Date().toISOString() }); Store.put('meta/moves', {}); ui.view = null; ui.tab = 'plan'; scrollTo(0, 0); render(); toast('New plan saved'); },
    'ask-pain': d => sheet({ type: 'pain', e: +d.e }),
    'pain-swap': () => { const e = ui.sheet.e, s = active(); hurt(e); sheet({ type: 'swap', e, ex: s.entries[e].ex, key: s.workout }); },
    'pain-skip': () => { const e = ui.sheet.e; ui.sheet = null; hurt(e); ACT.skip({ e }); },
    'pain-go': () => { const e = ui.sheet.e; ui.sheet = null; hurt(e); if (E.current(active().entries, ui.focus).e === e) draft(x => { if (x.kg) x.kg = E.down(x.kg); else x.reps = Math.max(1, x.reps - 3); }); toast('Stop if it still hurts'); },
    'ask-finish': () => sheet({ type: 'finish' }),
    finish: () => finish(active()),
    cancel: () => { ui.sheet = null; ui.view = null; letSleep(); edit(active().id, s => s.status = 'discarded'); },
    open: d => { ui.view = 'detail'; ui.id = d.id; scrollTo(0, 0); render(); },
    remove: d => { ui.view = null; edit(d.id, s => s.deletedAt = new Date().toISOString()); toast('Removed. You can bring it back below.'); },
    restore: d => { edit(d.id, s => delete s.deletedAt); toast('It is back'); },
    num: d => { const r = NUMBERS.flatMap(x => x[1]).find(x => x[0] === d.k); Store.put('meta/settings', { ...Store.get('meta/settings'), [d.k]: Math.max(r[3], Math.min(r[4], settings()[d.k] + +d.n)) }); },
    'reset-num': () => { const o = { ...Store.get('meta/settings') }; NUMBERS.flatMap(x => x[1]).forEach(([k]) => delete o[k]); Store.put('meta/settings', o); toast('Original numbers are back'); },
    sound: () => Store.put('meta/settings', { ...Store.get('meta/settings'), sound: settings().sound ? 0 : 1 }),
    'test-sound': () => { wakeAudio(); setTimeout(beep, 120); },
    export: exportBackup,
    alerts: () => Phone.ask().then(render),
    'alerts-settings': () => Phone.call('settings'),
    remind: () => { Store.put('meta/settings', { ...Store.get('meta/settings'), remind: settings().remind ? 0 : 1 }); if (Phone.alerts === 'undecided') Phone.ask().then(render); },
    'remind-at': d => Store.put('meta/settings', { ...Store.get('meta/settings'), remindAt: Math.max(300, Math.min(1320, settings().remindAt + +d.n)) }),
    import: () => sheet({ type: 'import' }),
    copy: async () => { const t = $('backup'); try { await navigator.clipboard.writeText(t.value); toast('Copied'); } catch { t.focus(); t.select(); toast('Select all and copy'); } },
    'read-paste': () => readText($('paste').value),
    'do-import': () => { Store.applyBackup(ui.sheet.r); ui.sheet = null; render(); toast('Backup imported'); },
    close: () => sheet(null),
  };
  Object.assign(ACT, X.acts);
  addEventListener('click', ev => {
    if (ev.target.id === 'sheet') return sheet(null);
    const b = ev.target.closest('[data-act]'); if (!b) return;
    // A double tap must never log the same set twice
    if (b.dataset.act === 'log') { const t = Date.now(); if (t - (log.t || 0) < 600) return; log.t = t; }
    ACT[b.dataset.act](b.dataset);
  });
  addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.run; if (k && ui.run) ui.run[k] = ev.target.value; });
  addEventListener('change', ev => { if (ev.target.id === 'file' && ev.target.files[0]) ev.target.files[0].text().then(readText); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (ui.view === 'workout') stayAwake(); render(); comeBack(); } else syncAlerts(); });
  // Saving in the background must never take the keyboard away while you type
  const quiet = () => { const a = document.activeElement; if (!(a && a.dataset && a.dataset.run)) render(); };
  Store.subscribe(quiet); Store.subscribe(syncAlerts);
  setTimeout(() => { ui.waited = true; quiet(); }, 10000);
  Store.init().then(comeBack);
}
