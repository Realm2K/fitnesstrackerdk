{
  const E = Engine, U = UI, $ = id => document.getElementById(id);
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
  const lastAt = s => Math.max(Date.parse(s.startedAt) || 0, ...s.entries.flatMap(e => e.sets.map(x => Date.parse(x.at) || 0))), ago = s => Date.now() - lastAt(s);
  const left = s => E.setCount(s) > 0 && ago(s) > 4 * 36e5; // forgotten, not paused
  const save = s => Store.put('sessions/' + s.id, s);
  const edit = (id, f) => { const s = Store.clone(Store.get('sessions/' + id)); f(s); return save(s); };
  const info = ex => EXERCISES[ex] || { name: ex, load: 'pair', start: 8, rest: 'long', cue: '' };
  // For the middle of a sentence. Bulgarian and Romanian keep their capital.
  const low = ex => info(ex).name.toLowerCase().replace(/\b(bulgarian|romanian)\b/g, w => w[0].toUpperCase() + w.slice(1));
  const wname = s => s.name || (plan().workouts[s.workout] || {}).name || 'Workout ' + s.workout;

  // ---- text ----
  const formats = {}; // making a date format is slow, using one is not, and a long history needs hundreds
  const fmtDay = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => { const k = JSON.stringify(o); return (formats[k] = formats[k] || new Intl.DateTimeFormat('en-GB', o)).format(new Date(d + 'T12:00')); };
  const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const each = ex => info(ex).load === 'pair' ? 'kg each' : 'kg';
  const amount = x => x.kg ? `${x.kg} kg × ${x.reps}` : `${x.reps} reps`;
  const setsText = sets => {
    if (sets.every(s => !s.kg)) return sets.map(s => s.reps).join(', ') + ' reps';
    return sets.map((s, i) => i && s.kg === sets[i - 1].kg ? s.reps : `${s.kg}${i ? '' : ' kg'} × ${s.reps}`).join(', ');
  };
  const targetText = t => {
    const same = t.sets.every(s => s.kg === t.sets[0].kg && s.reps === t.sets[0].reps);
    return same ? `${t.sets[0].kg ? t.sets[0].kg + ' kg, ' : ''}${t.sets.length} × ${t.sets[0].reps}` : setsText(t.sets);
  };
  const inDays = d => (n => n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`)(E.daysBetween(today(), d));
  const nSets = n => `${n} set${n === 1 ? '' : 's'}`;
  let toastT, undo = null; // back: what the Undo button does, for a tap you didn't mean
  function toast(m, back, cls = '') { const t = $('toast'); t.textContent = m; undo = back || null; if (back) t.insertAdjacentHTML('beforeend', '<button data-act="undo">Undo</button>'); if (cls) t.insertAdjacentHTML('afterbegin', U.icon(cls)); t.className = `on ${back ? 'undo' : cls}`.trim(); clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; undo = null; }, back ? 7000 : 2600); }

  // ---- sound and keeping the screen on ----
  let ctx = null, lock = null, lockState = 'unknown';
  function wakeAudio() { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume(); } catch { ctx = null; } }
  function beep() {
    if (Phone.on) { if (settings().sound) Phone.call('beep'); else Phone.buzz('end'); return; } // the beeps come with a vibration of their own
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
  const X = Extra({ E, ui, esc, info, low, today, settings, sessions, plan, pain, upNext, moves, fmtDay, inDays, amount, toast,
    planUse: ex => planUse(ex), render: () => render(), sheet: s => sheet(s), open: id => ACT.open({ id }), start: (key, mode, own) => start(key, mode, own) });

  // ---- pictures ----
  // The 3D figure is redrawn about 30 times a second while it is on screen
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const fig = (ex, moving) => !LIB[ex] ? '' : moving === true ? Figure.live(ex, still.matches ? 1 : 'move') : Figure.still(ex, moving);
  let drawn = 0;
  (function frame(now) {
    requestAnimationFrame(frame);
    if (now - drawn < 30 || document.hidden) return;
    drawn = now; Figure.tick(now);
  })(0);

  // ---- today ----
  function saveNote() {
    const s = Store.status();
    if (Store.unread && !sessions().length) return `<p class="alert"><b>Your history can't be read right now.</b> It is not gone. Close the app and open it again.</p>`;
    if (Phone.on && s !== 'risk') return s === 'local' ? `<p class="alert"><b>Your phone is not saving properly.</b> Export a backup from Settings, then restart the app.</p>` : '';
    if (s === 'risk') return `<p class="alert"><b>Not saved.</b> This browser is blocking storage. Export a backup from Settings before you close the app.</p>`;
    if (s === 'local') return `<p class="note small">Saved on this phone only right now. Export a backup from Settings now and then.</p>`;
    return '';
  }
  function alertNote() {
    const n = [];
    if (Phone.on && !sessions().length) n.push(U.go('Import a backup', 'data-act="import"', 'undo', 'If you used the web version before'));
    if (Phone.on && Phone.alerts === 'undecided') n.push(U.go('Allow alerts', 'data-act="alerts"', 'bell', 'When rest is over, and on training days'));
    return n.length ? `<div class="list gap">${n.join('')}</div>` : '';
  }
  // At most one line above the start button, and only about today. Everything else waits further down.
  function hello(all, d, nx, ph, st, S) {
    if (ph.gap >= S.comebackDays1) return `<p class="note"><b>Good to see you.</b> Your history is all here. Today is lighter on purpose, so just enjoy getting going again.</p>`;
    if (E.easyOn(d, S)) return `<div class="note"><p><b>Easier week until ${fmtDay(E.addDays(S.easyFrom, 6), { weekday: 'long' })}.</b> It counts in full.</p><button class="plain" data-act="easier-end">Back to normal now</button></div>`;
    const x = !nx.doneToday && E.easierWeek(all, d, S, easier().no);
    if (x) return `<div class="note"><p><b>${esc(x.reason)}</b> ${x.kind === 'drop' ? 'That often means you need rest.' : 'A lighter one now helps you keep going.'} Easier week? Same weights, 2 sets, 3 fewer reps.</p><div class="pair" style="margin-top:10px"><button class="second" data-act="easier-yes">Easier week</button><button class="second" data-act="easier-no">Not now</button></div></div>`;
    if (X.hello(st, d)) return X.hello(st, d);
    if (nx.date !== d || nx.doneToday) return '';
    if (E.isEasyWeek(all, d, S)) return `<p class="note"><b>Week ${ph.week} is short on purpose.</b> Two sets of everything, and it counts in full.</p>`;
    if (ph.week === S.easyWeekTo + 1 && !st.thisWeek) return `<p class="note"><b>You got past week ${S.easyWeekTo}.</b> That was the hard part.</p>`;
    return '';
  }
  function viewToday() {
    const S = settings(), all = sessions(), d = today(), act = active(), nx = upNext(d), st = E.streak(all, d, S), ph = E.phase(all, d, S), total = E.counted(all, S).length;
    const top = `${hero(total, st, S)}\n    <div class="stack">${saveNote()}${act ? `<div class="sheet-card"><h1>${esc(wname(act))}</h1><p class="soft">${left(act) ? `Still open from ${act.date === d ? 'earlier today' : fmtDay(act.date, { weekday: 'long' })}` : 'Still open'}, ${nSets(E.setCount(act))} saved.</p><div class="go">${left(act) ? `<button class="big" data-act="finish">${U.icon('check')}Finish it</button><button class="second" data-act="resume">Continue it now</button>` : `<button class="big" data-act="resume">${U.icon('play')}Continue workout</button><button class="second" data-act="ask-finish">Finish or cancel it</button>`}</div></div>` : ''}</div>`;
    if (act) return top + weekCard(all, d, st, S);
    const key = ui.pick || nx.workout, other = plan().order.filter(k => k !== key), w = plan().workouts[key];
    const entries = E.build(key, 'full', all, d, plan(), S, pain()), mid = E.build(key, 'mid', all, d, plan(), S, pain()), short = E.build(key, 'short', all, d, plan(), S, pain());
    // A reason that several exercises share is said once, above the list
    const said = e => e.target.reason.replace(/, rounded down to [^,.]*,/, ' and').replace(/, rounded down to [^,.]*/, ''); // the weight itself stands right above
    const why = entries.map(said), times = t => why.filter(x => x === t).length, most = why.reduce((a, t) => times(t) > times(a) ? t : a), shared = times(most) > 1 && times(most) * 2 >= why.length ? most : '';
    const items = w.items.map(i => i.ex), reordered = entries.some(e => e.split) || entries.map(e => e.ex).join() !== items.filter(x => entries.some(e => e.ex === x)).join();
    const now = nx.date === d && !nx.doneToday, back = ph.gap >= S.comebackDays1, free = !now && !ui.pick && total > 0 && !back; // free: nothing to do today, and the page says so
    const day = E.daysBetween(d, nx.date) === 1 ? 'tomorrow' : fmtDay(nx.date), when = free ? `Next: ${esc(w.name)}, ${day}${nx.moved ? ', moved by you' : ''}.` : now ? nx.backup && !back ? `A good backup day.${E.isEasyWeek(all, d, S) ? '' : ' The short version is fine too.'}` : 'Planned for today' : `Planned for ${day}${nx.moved ? ', moved by you' : ''}`;
    const go = (mode, cls, text) => `<button class="${cls}" data-act="start" data-mode="${mode}" data-key="${esc(key)}">${text}</button>`, full = E.minutes(entries, 'full', S);
    return `${top}
    ${hello(all, d, nx, ph, st, S)}<div class="sheet-card"><h1>${free ? nx.doneToday ? 'Done for today' : 'Rest day' : esc(w.name)}</h1><p class="soft">${when}</p>
    ${free && nx.doneToday ? go('full', 'plain', 'Do it today anyway') : `<div class="go">${free ? go('full', 'second', `Do it today, about ${full} min`) : go('full', 'big', `${U.icon('play')}Start, about ${full} min`)}
    <div class="pair">${go('short', 'second', `Short, ${E.minutes(short, 'short', S)} min`)}${go('mid', 'second', `Medium, ${E.minutes(mid, 'mid', S)} min`)}</div>
    ${key === nx.workout ? X.later(nx, d) : ''}</div>`}</div>${alertNote()}
    ${E.dow(d) === 5 && nx.date !== d ? X.saturday(nx, d) : ''}
    <div class="section"><h2>${free ? 'Next time' : "What you'll do"}</h2>${shared ? `<p class="small soft">${times(shared) === why.length ? esc(shared) : /:/.test(shared) ? `${esc(shared)}` : `Mostly: ${esc(shared[0].toLowerCase() + shared.slice(1))}`}</p>` : ''}<ul class="lifts pics">${entries.map(e => `<li><button data-act="show" data-ex="${esc(e.ex)}">${LIB[e.ex] ? Figure.thumb(e.ex) : ''}<span><b>${esc(info(e.ex).name)}</b><span class="num">${esc(targetText(e.target))}</span>${said(e) === shared ? '' : `<span class="small soft">${esc(said(e))}</span>`}</span>${U.icon('next', 'end')}</button></li>`).join('')}</ul>
    ${reordered ? '<p class="small soft">Order changed so you adjust the dumbbells less. <button class="link tall" data-act="my-order">Use my order</button></p>' : ''}${X.stillTip(d)}</div>
    <div class="list section">${other.map(k => U.go(`Do ${esc(plan().workouts[k].name)} instead`, `data-act="pick" data-key="${esc(k)}"`, 'swap')).join('')}${U.go('Log a run', 'data-act="run"', 'run')}</div>
    ${weekCard(all, d, st, S)}`;
  }

  // Without a streak and before the first session of the week the line is a goal, never a zero
  const hero = (total, st, S, fresh) => `<div class="rack">${U.rack(X.filled(total), fresh)}<p class="rackline"><b>${X.countLine(total)}</b><span class="pill">${st.now ? `${st.now}-week streak` : st.thisWeek ? `${st.thisWeek} of ${S.sessionsPerWeek} this week` : `Goal: ${S.sessionsPerWeek} a week`}</span></p></div>`;

  // What you did and what improved. What is next stands at the top of the page. A week without training is simply not shown.
  function weekText(all, monday, S) {
    const x = E.week(all, monday, S), n = x.better.length; if (!x.sessions && !x.runs) return '';
    return `${x.sessions ? U.stats([[x.sessions, `session${x.sessions > 1 ? 's' : ''}`], [x.sets, `set${x.sets === 1 ? '' : 's'}`], x.minutes && [x.minutes, 'minutes']]) : ''}${x.runs ? `<p>${x.runs} run${x.runs > 1 ? 's' : ''}, ${x.km} km.</p>` : ''}${n ? `<h3>What improved</h3><ul class="lifts slim">${x.better.slice(0, 3).map(b => `<li><p class="row"><b>${esc(info(b.ex).name)}</b><span class="num">${amount(b.to)}</span></p></li>`).join('')}</ul>${n > 3 ? `<p class="small soft">And ${n - 3} more.</p>` : ''}` : ''}`;
  }
  function weekCard(all, d, st, S) {
    const mon = E.weekStart(d), now = weekText(all, mon, S), last = !now && weekText(all, E.addDays(mon, -7), S), month = X.monthTip(d);
    if (!now && !last) return month && `<div class="section">${month}</div>`;
    return `<div class="section"><h2>${last ? 'Last week' : 'This week'}</h2>${now || last}
      ${(t => t && `<p class="small soft">${t}</p>`)([st.now < 2 && `A week counts with ${S.sessionsPerWeek} sessions, short ones included.`, X.spareLine(st), st.best > st.now && st.best > 1 && `Best streak: ${st.best} weeks.`].filter(Boolean).join(' '))}${month}</div>`;
  }

  // ---- workout ----
  function start(key, mode, own) { // own: a ready-made list of exercises instead of one from the plan
    wakeAudio(); stayAwake(); if (Phone.alerts === 'undecided') Phone.ask().then(render);
    const S = settings(), now = new Date(), id = E.localDate(now) + '-' + Math.random().toString(36).slice(2, 9);
    save({ id, type: 'lift', workout: key, name: own ? own.name : plan().workouts[key].name, mode, status: 'active', date: E.localDate(now), startedAt: now.toISOString(), warm: false, entries: own ? own.entries : E.build(key, mode, sessions(), E.localDate(now), plan(), S, pain()), rest: null, draft: null });
    ui.view = 'workout'; ui.focus = null; ui.pick = null; scrollTo(0, 0); render();
  }
  const swapped = (s, e) => s.entries.some(x => x.from === e.ex);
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
  const chip = (s, i, j, now) => { const e = s.entries[i], x = e.sets[j], t = e.target.sets[Math.min(j, e.target.sets.length - 1)]; return x ? `<button class="chip done" data-act="edit-set" data-id="${esc(s.id)}" data-e="${i}" data-s="${j}" aria-label="Set ${j + 1}, ${x.kg ? x.kg + ' kg, ' : ''}${x.reps} reps. Edit">${U.icon('check')}${x.kg ? x.kg + ' × ' : ''}${x.reps}</button>` : `<span class="chip${now ? ' now' : ''} soft">${t.kg ? t.kg + ' × ' : ''}${t.reps}</span>`; };
  const chipRow = (list, cls = '') => `<div class="chips n${list.length}${cls}">${list.join('')}</div>`;
  const warmSet = s => { const e = s.entries[0], kg = e.target.sets[0].kg; return `${info(e.ex).name}: ${kg ? `8 easy reps with ${E.roundDown(kg / 2)} kg${kg >= 24 ? `, then 4 with ${E.roundDown(kg * .75)} kg` : ''}` : '5 easy reps'}`; };
  function dockRest(s) {
    if (!s.rest || Date.now() - s.rest.endsAt > 9e5) return '';
    return `<div class="rest" id="rest"><span class="fill" id="fill"></span><span class="t" id="time" role="timer"></span><button data-act="rest" data-n="-15" aria-label="15 seconds less">−15</button><button data-act="rest" data-n="15" aria-label="15 seconds more">+15</button><button data-act="rest-skip">Skip</button></div>`;
  }
  // The last set may go past its target: that shows the rules what you can do. Not on a first try, after a break, in an easier week or with pain.
  const goOnReps = (e, cur, n) => n > 1 && cur.set === n - 1 && ['reps', 'repeat', 'up', 'harder', 'return'].includes(e.target.kind) && !e.target.pre && !hurts(e.ex);
  function viewWorkout(s) {
    const S = settings(), cur = E.current(s.entries, ui.focus), rate = toRate(s);
    const head = `<div class="top"><button class="back" data-act="leave">${U.icon('back')}Back</button><span class="soft">${esc(wname(s))}${{ short: ', short', mid: ', medium' }[s.mode] || ''}</span><button class="mini" data-act="ask-finish">Finish</button></div>
      <div class="bar" aria-hidden="true">${s.entries.map(e => `<i><b style="width:${e.skipped ? 0 : Math.min(100, e.sets.length / E.planned(e) * 100)}%"></b></i>`).join('')}</div>${Store.status() === 'risk' || Phone.on ? saveNote() : ''}`;
    if (!s.warm) return `${head}<h1>Warm up first</h1><p class="soft">${{ short: 'About 2 minutes.', mid: 'About 3 minutes.' }[s.mode] || 'About 5 minutes.'} Easy pace.</p>
      <ul class="lifts steps">${[...WARMUP[s.mode] || WARMUP.full, warmSet(s)].map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <p class="note gap">You train without a spotter. On every set, stop while you still have 1 or 2 good reps left.</p>
      <div class="dock"><div><button class="big" data-act="warm">Warm-up done</button></div></div>`;
    if (rate.length) return `${head}${rate.map(i => `<h1>How was ${esc(low(s.entries[i].ex))}?</h1><p class="soft">${esc(setsText(s.entries[i].sets))}. How many good reps were left at the end?</p>
      <div class="rate">${[['easy', 'Easy', '4+ left'], ['good', 'Good', '1–3 left'], ['hard', 'Too hard', '0 left']].map(([v, l, left], n) => `<button data-act="rate" data-e="${i}" data-v="${v}">${U.level(n + 1)}${l}<small>${left}</small></button>`).join('')}</div>`).join('')}
      ${chipRow(rate.flatMap(i => s.entries[i].sets.map((x, j) => chip(s, i, j))))}
      <p class="small soft">Tap a set to correct it.</p><div class="pair gap"><button class="second" data-act="add-set" data-e="${rate[0]}">Do one more set</button><button class="second" data-act="no-rate">Skip this question</button></div>
      ${s.rest ? `<div class="dock"><div>${dockRest(s)}</div></div>` : ''}`;
    if (!cur) return `${head}<h1>That's all of it.</h1><p class="soft">${nSets(E.setCount(s))} saved.</p>${others(s, -1)}
      <div class="dock"><div><button class="big" data-act="finish">Finish workout</button></div></div>`;
    const e = s.entries[cur.e], x = info(e.ex), d = draftFor(s, cur), n = E.planned(e), last = E.perfs(e.ex, sessions()).pop(), was = lastKg(s, cur.e);
    const partner = e.pair ? s.entries.filter(y => y.pair === e.pair && y !== e).map(y => low(y.ex)).join(', ') : '';
    const check = d.kg && (was === null || was !== d.kg) ? `Check the locks: ${d.kg} kg${x.load === 'pair' ? ' on both' : ''}.` : '';
    return `${head}<div class="lift"><div><h1>${esc(x.name)}</h1>
      <p class="soft">Set ${cur.set + 1} of ${n}${x.perSide ? ', reps per side' : ''}${partner ? `, alternating with ${esc(partner)}` : ''}</p></div>${LIB[e.ex] ? `<button class="how" data-act="show" data-ex="${esc(e.ex)}" aria-label="How to do ${esc(x.name)}">${fig(e.ex, true)}</button>` : ''}</div>
      ${chipRow(Array.from({ length: n }, (_, j) => chip(s, cur.e, j, j === cur.set)), ' now')}
      <div class="dials">${E.isBody(e.ex) ? '' : dial('kg', d.kg, each(e.ex), 'open-kg')}${dial('reps', d.reps, 'reps', 'open-reps')}</div>
      ${last ? `<p class="cue">Last time: <b class="num">${esc(setsText(last.sets))}</b></p>` : ''}${e.target.tip ? `<p class="small"><b>${esc(e.target.tip)}</b></p>` : ''}
      ${X.noteLine(e.ex)}
      ${X.warmLine(s, cur)}
      ${cur.set || !e.target.reason ? '' : `<p class="small soft cue">${esc(e.target.reason)}</p>`}<p class="small soft cue">${esc(x.cue)}</p>
      ${cur.set ? '' : X.noteAdd(e.ex)}
      <div class="three"><button data-act="ask-swap" data-e="${cur.e}">${U.icon('swap')}Swap</button><button data-act="skip" data-e="${cur.e}">${U.icon('skip')}Skip</button>${hurts(e.ex) ? `<button data-act="fine" data-ex="${esc(e.ex)}">${U.icon('check')}Feels fine</button>` : `<button data-act="ask-pain" data-e="${cur.e}">${U.icon('pain')}This hurts</button>`}</div>${others(s, cur.e)}
      <div class="dock"><div>${dockRest(s)}<p class="small">${check ? `<b>${check}</b> ` : ''}${goOnReps(e, cur, n) ? `${check ? 'M' : 'Last set: m'}ore reps are fine. Stop ${x.press ? '2 reps' : '1 rep'} early.` : !x.press ? 'Leave 1–2 reps.' : check ? 'Stop 2 reps early.' : 'No spotter: stop 2 reps early.'}</p><button class="big" data-act="log">Log set</button></div></div>`;
  }
  const dial = (act, v, unit, open) => `<div class="dial"><button class="pm" data-act="${act}" data-n="-1" aria-label="Less, ${unit}">−</button><button class="val" ${open ? `data-act="${open}"` : 'tabindex="-1"'} aria-label="${v} ${unit}">${v}<small>${unit}</small></button><button class="pm" data-act="${act}" data-n="1" aria-label="More, ${unit}">+</button></div>`;
  function others(s, cur) {
    const rest = s.entries.map((e, i) => i).filter(i => i !== cur);
    return rest.length ? `<div class="section"><h2>${cur < 0 ? 'What you did' : 'Rest of the workout'}</h2><ul class="lifts">${rest.map(i => { const e = s.entries[i]; return `<li class="split"><span><b>${esc(info(e.ex).name)}</b><span class="small soft">${e.skipped ? 'skipped' : e.cut ? `${nSets(e.sets.length)}, then ${swapped(s, e) ? 'swapped' : 'skipped'}` : `${e.sets.length} of ${E.planned(e)} sets`}</span></span>${complete(e) && !e.skipped && !(e.cut && !swapped(s, e)) ? U.icon('check', 'ok') : `<button class="mini" data-act="${e.skipped || e.cut ? 'unskip' : 'jump'}" data-e="${i}">${e.skipped || e.cut ? 'Bring back' : 'Do now'}</button>`}</li>`; }).join('')}</ul></div>` : '';
  }
  function log(s) {
    const S = settings(), cur = E.current(s.entries, ui.focus), d = draftFor(s, cur);
    wakeAudio(); stayAwake(); Phone.buzz('log');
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
    t.textContent = left > 0 ? clock(left) : left > -3 ? 'Next set' : `Next set, +${clock(-left)}`;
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
  // What the Lock Screen shows during a workout. A workout left open for hours is not going on any more.
  const LIVEHOURS = 3;
  function liveNow() {
    const s = active(); if (!s) return null;
    const seen = [s.startedAt, ...s.entries.flatMap(e => e.sets.map(x => x.at || ''))].sort().pop();
    if (Date.now() - Date.parse(seen) > LIVEHOURS * 36e5) return null;
    const at = { id: s.id, name: wname(s), done: E.setCount(s), total: s.entries.reduce((n, e) => n + (e.skipped ? e.sets.length : E.planned(e)), 0) };
    if (!s.warm) return { ...at, title: 'Warm-up', line: `Then ${low(s.entries[0].ex)}` };
    const cur = E.current(s.entries, ui.focus); if (!cur) return { ...at, title: 'All sets done', line: 'Open the app to finish' };
    const e = s.entries[cur.e], d = draftFor(s, cur);
    return { ...at, title: info(e.ex).name, line: `Set ${cur.set + 1} of ${E.planned(e)}: ${amount(d)}`, ...(s.rest ? { from: s.rest.endsAt / 1000 - s.rest.total, to: s.rest.endsAt / 1000 } : {}) };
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
  function dailyList() {
    const S = settings(), t = S.creatineAt;
    return S.creatine ? [{ id: 'creatine', at: [Math.floor(t / 60), t % 60], title: 'Creatine', body: 'Once a day, on rest days too.' }] : [];
  }
  // The Home Screen widget: what it says today and on each of the next 28 days, since it can't work that out itself.
  // It never counts missed days. After a break, and when the list runs out, there is no day at all.
  function nextList() {
    const S = settings(), all = sessions(), d = today(), p = plan(), act = active(), seen = {};
    const about = (key, date) => { const k = key + E.weekStart(date); return seen[k] = seen[k] || `About ${E.minutes(E.build(key, 'full', all, date, p, S, pain()), 'full', S)} min`; };
    const list = E.ahead(all, d, p, S, moves()).map(x => {
      const n = E.daysBetween(x.from, x.date), title = p.workouts[x.workout].name, day = fmtDay(x.date, n > 6 ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long' });
      if (x.done) return { from: x.from, when: 'Done for today', title, line: `Next, on ${day}`, done: true };
      if (x.gap >= S.comebackDays1) return { from: x.from, when: 'Whenever you like', title, line: 'Starts lighter', done: false };
      return { from: x.from, when: n === 0 ? x.backup ? 'Fits today' : 'Today' : n === 1 ? 'Tomorrow' : day, title, line: about(x.workout, x.date), done: false };
    });
    if (act) list[0] = { from: d, when: 'Still open', title: wname(act), line: 'Tap to continue', done: false };
    const end = list[list.length - 1]; list.push({ ...end, from: E.addDays(end.from, 1), when: 'Whenever you like', line: end.line.startsWith('Starts') ? end.line : 'A short one counts', done: false });
    return list.filter((x, i) => !i || JSON.stringify({ ...x, from: 0 }) !== JSON.stringify({ ...list[i - 1], from: 0 }));
  }
  function syncAlerts() { if (Phone.on && Store.loaded) { Phone.rest(restAlert()); Phone.live(liveNow()); Phone.reminders(reminderList()); Phone.daily(dailyList()); Phone.next(nextList); } }
  // Coming back to the app: tapping the rest alert, the workout on the Lock Screen or the widget opens the workout.
  // With no workout open, the widget opens Today.
  async function comeBack() {
    if (!Phone.on) return;
    const from = await Phone.call('opened').catch(() => ''); await Phone.check();
    if (['rest', 'next'].includes(from) && active()) ACT.resume(); else if (from === 'next') ACT.leave(); else render();
    syncAlerts();
  }
  // The phone closes apps in the background. Opened again within the hour, you are back at the set you were at.
  function backToSet() {
    const s = active(); if (!s || ui.view || ui.tab !== 'today' || ago(s) > 36e5) return;
    const at = i => Math.max(0, ...s.entries[i].sets.map(x => Date.parse(x.at) || 0)), last = s.entries.map((e, i) => i).sort((a, b) => at(b) - at(a))[0], e = s.entries[last];
    if (at(last) && !e.pair && !complete(e)) ui.focus = last;
    ui.view = 'workout'; stayAwake(); render();
  }

  // ---- finish ----
  function finish(s) {
    edit(s.id, x => { const at = x.entries.flatMap(e => e.sets.map(s => s.at || '')).sort().pop(), old = at && Date.now() - Date.parse(at) > 36e5; x.status = 'done'; x.endedAt = old ? at : new Date().toISOString(); x.rest = null; x.draft = null; });
    letSleep(); ui.view = 'finish'; ui.id = s.id; ui.focus = null; ui.sheet = null; scrollTo(0, 0); render(); Store.flush();
    if (Phone.on && !Store.unread) Phone.backup(today().slice(0, 7), Store.exportAll());
  }
  // Finished by accident, or a set still to do
  const goOn = s => s.date === today() && s.entries.length && !active() ? `<button class="plain" data-act="go-on" data-id="${esc(s.id)}">Not finished? Go on with it</button>` : '';
  function viewFinish(s) {
    const S = settings(), all = sessions(), ok = E.counts(s, S), total = E.counted(all, S).length, recs = E.records(s, all), nx = upNext(), ph = E.phase(all, today(), S), st = E.streak(all, today(), S);
    const mins = Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 6e4));
    const goal = ok && X.goalText(total);
    const past = ph.week === S.easyWeekTo && st.thisWeek === S.sessionsPerWeek && ok;
    return `${hero(total, st, S, ok)}
      <h1>${goal ? goal.title : past ? `Week ${S.easyWeekTo} is done.` : ok ? 'Session done.' : 'Saved.'}</h1>
      <p>${goal ? goal.text : past ? 'Weeks 3 and 4 are behind you. That was the hard part.' : ok ? s.mode === 'short' ? 'Short sessions count in full.' : 'Another dumbbell on the rack.' : `${nSets(E.setCount(s))} saved in your history. A session counts towards 16 from ${S.minSetsToCount} sets.`}</p>
      ${ok ? U.stats([[mins, `minute${mins === 1 ? '' : 's'}`], [E.setCount(s), 'sets'], recs.length && [recs.length, `record${recs.length === 1 ? '' : 's'}`]]) : ''}
      ${recs.length ? `<div class="section"><h2>New records</h2><ul class="lifts slim records">${recs.map(r => `<li>${U.icon('star')}<p class="row"><b>${esc(info(r.ex).name)}</b><span class="num">${amount(r)}</span></p>${r.kind === 'weight' ? '<p class="small soft">Heaviest weight so far</p>' : ''}</li>`).join('')}</ul></div>` : ''}
      <div class="section"><h2>Next</h2><div class="note dayline"><p>${esc(plan().workouts[nx.workout].name)}, ${nx.date === today() ? 'today' : `${fmtDay(nx.date, { weekday: 'long' })}<span class="vh"> ${fmtDay(nx.date, { day: 'numeric', month: 'long' })}</span>`}</p>${U.day(nx.date)}<button class="mini" data-act="later" data-key="${esc(nx.workout)}" aria-label="Pick another day">Move</button></div></div>
      ${backupHint()}${goOn(s)}<div class="go stay"><button class="big" data-act="tab" data-tab="today">Done</button></div>`;
  }

  // ---- plan ----
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  function viewPlan() {
    const p = plan(), S = settings(), up = E.upcoming(sessions(), today(), p, S, moves()), seen = new Set();
    return `<div class="page stack"><h1>Plan</h1>
      <div class="section"><h2>Coming up</h2><ul class="lifts">${up.map(x => { const first = !seen.has(x.workout); seen.add(x.workout); return `<li class="split"><span><b>${esc(p.workouts[x.workout].name)}</b><span class="small soft"><span class="vh">${fmtDay(x.date)}, </span><span class="cap">${x.moved && first ? 'moved by you, ' : x.backup ? 'backup day, ' : ''}${inDays(x.date).toLowerCase()}</span></span></span>${U.day(x.date, first && x === up[0] ? 'first' : '')}${first ? `<button class="mini" data-act="ask-move" data-key="${esc(x.workout)}">Move</button>` : ''}</li>`; }).join('')}</ul><p class="small soft">Tuesdays and Fridays are never planned. An easy run or short workout on Saturday is a bonus, never a must.</p></div>
      ${p.order.map(k => { const w = p.workouts[k], full = E.build(k, 'full', [], today(), p, { ...S, fullMinutes: 999, easyWeekFrom: 99, easyWeekTo: 0 }), m = E.minutes(full, 'full', S); return `<div class="section"><div class="headline"><h2>${esc(w.name)}</h2><button class="mini" data-act="ask-day" data-key="${esc(k)}" aria-label="Usually on ${DAYS[w.day ?? E.mainDays(p)[p.order.indexOf(k)]]}. Change">${DAYS[w.day ?? E.mainDays(p)[p.order.indexOf(k)]]}s</button></div>
        <ul class="lifts">${w.items.map((it, i) => `<li class="split"><button class="grow" data-act="ask-item" data-key="${esc(k)}" data-i="${i}"><b>${esc(info(it.ex).name)}</b><span class="small soft">${i < S.shortExercises ? 'Short version too' : it.pair ? 'Alternating' : ''}</span></button><button class="mini sq" data-act="sets" data-key="${esc(k)}" data-i="${i}" data-n="-1" aria-label="One set less">−</button><span class="num sets">${nSets(it.sets)}</span><button class="mini sq" data-act="sets" data-key="${esc(k)}" data-i="${i}" data-n="1" aria-label="One set more">+</button></li>`).join('')}</ul>
        <p class="small soft">About ${m} minutes.${m > S.fullMinutes ? ` More than ${S.fullMinutes}, so the last exercises are shortened when you start.` : ''} Tap an exercise to move, swap or remove it.</p>
        <button class="second" data-act="ask-add" data-key="${esc(k)}">${U.icon('plus')}Add an exercise</button></div>`; }).join('')}
      <div class="section"><h2>Change the whole plan</h2><div class="list">${planLog().length ? U.go('Undo the last change', 'data-act="undo-plan"', 'undo') : ''}${U.go('Build a new plan', 'data-act="gen"', 'plus', 'From your goal, days and time')}${JSON.stringify(p.workouts) !== JSON.stringify(DEFAULT_PLAN.workouts) ? U.go('Go back to the starting plan', 'data-act="first-plan"', 'plan') : ''}</div><p class="small soft">Changing the plan never touches your history.</p></div></div>`;
  }
  const GOALS = { muscle: 'Build muscle', strength: 'Get stronger', habit: 'Keep it going' };
  function viewGen() {
    const g = ui.gen, opt = (k, v, t, on, off) => `<button data-act="gen-set" data-k="${k}" data-v="${v}" aria-pressed="${on}" ${off ? 'disabled' : ''}>${t}</button>`;
    const near = d => g.days.some(x => x !== d && [1, 6].includes(Math.abs(x - d)));
    const p = g.days.length ? E.generate(g, LIB, NEEDS_BENCH, settings()) : null;
    return `<div class="page stack">${U.back('Plan', 'tab', 'data-tab="plan"')}<h1>Build a new plan</h1>
      <h2>Goal</h2><div class="opts">${Object.entries(GOALS).map(([k, t]) => opt('goal', k, t, g.goal === k)).join('')}</div>
      <h2>Days</h2><div class="opts">${[0, 2, 3, 5, 6].map(d => opt('day', d, DAYS[d], g.days.includes(d), !g.days.includes(d) && (near(d) || g.days.length > 2))).join('')}</div><p class="small soft">Up to 3, with a day of rest in between.</p>
      <h2>Time</h2><div class="opts">${[15, 30, 45].map(t => opt('time', t, t + ' min', g.time === t)).join('')}</div>
      <h2>Equipment</h2><div class="opts">${opt('bench', 1, 'Bench and dumbbells', g.bench)}${opt('bench', 0, 'Dumbbells only', !g.bench)}</div>
      <h2>Focus, up to two</h2><div class="opts">${Object.entries(GROUPS).map(([k, t]) => opt('focus', k, t, g.focus.includes(k), !g.focus.includes(k) && g.focus.length > 1)).join('')}</div>
      ${p ? `<div class="section"><h2>Your new plan</h2>${p.order.map(k => `<div class="note"><p><b>${p.workouts[k].name}</b>, ${DAYS[p.workouts[k].day]}</p><ul class="tips">${p.workouts[k].items.map(i => `<li>${esc(info(i.ex).name)}, ${i.sets} sets</li>`).join('')}</ul></div>`).join('')}<p class="small soft">Every workout covers the whole body. Your focus comes first. ${{ muscle: 'Mostly 3 sets each.', strength: 'More sets on the first two lifts.', habit: '2 sets each, so it is easy to finish.' }[g.goal]}</p><button class="big" data-act="gen-use">Use this plan</button><p class="small soft">You can edit it afterwards, or undo it.</p></div>` : '<p class="soft">Pick at least one day.</p>'}</div>`;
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
    return `<div class="section">${head}<div class="note"><p>${short(s.date)}: <b class="num">${amount(s)}</b></p>
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="Best set over time">${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#dccfb2"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
      <text x="${x(a[0])}" y="${H - 6}" text-anchor="start">${short(a[0].date)}</text><text x="${x(a[a.length - 1])}" y="${H - 6}" text-anchor="end">${short(a[a.length - 1].date)}</text>
      <line x1="${x(s)}" x2="${x(s)}" y1="${T}" y2="${H - B}" stroke="#8a7f68"/><polygon points="${x(a[0]).toFixed(1)},${H - B} ${a.map(p => `${x(p).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ')} ${x(a[a.length - 1]).toFixed(1)},${H - B}" fill="#1d4f91" opacity=".09"/><polyline points="${a.map(p => `${x(p).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ')}" fill="none" stroke="#1d4f91" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${a.map((p, j) => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.score).toFixed(1)}" r="${j === i ? 6 : 4}" fill="#1d4f91" stroke="#fffdf6" stroke-width="2"/>`).join('')}
      ${a.map((p, j) => `<rect x="${mid(j).toFixed(1)}" y="0" width="${Math.max(1, mid(j + 1) - mid(j)).toFixed(1)}" height="${H}" fill="transparent" data-act="pt" data-i="${j}"/>`).join('')}</svg></div>
      <p class="small soft">${E.isBody(ex) ? 'Reps in your best set each time.' : 'Your best set each time, weight and reps combined into one number, so both more reps and more weight move the line up.'}${easier().from ? ' Easier weeks are left out.' : ''}</p>
      <details><summary>All numbers</summary><ul class="lifts">${all.slice().reverse().map(p => `<li><p class="row"><span>${fmtDay(p.date, { day: 'numeric', month: 'long', year: 'numeric' })}</span><span class="num">${amount(p)}</span></p></li>`).join('')}</ul></details></div>`;
  }

  // ---- exercises ----
  const planUse = ex => plan().order.filter(k => plan().workouts[k].items.some(i => i.ex === ex));
  function viewLibrary() {
    const tile = k => `<button class="card tile" data-act="show" data-ex="${k}">${Figure.thumb(k)}<span><b>${esc(info(k).name)}</b>${planUse(k).length ? `<span class="small soft">In ${planUse(k).map(w => plan().workouts[w].name).map(esc).join(' and ')}</span>` : ''}</span></button>`;
    const pick = (g, t) => `<button data-act="group" data-v="${g}" aria-pressed="${(ui.group || '') === g}">${t}</button>`;
    return `<div class="page stack"><h1>Exercises</h1><p class="soft">Everything here works with your bench and dumbbells, or nothing at all.</p><div class="opts strip" role="group" aria-label="Muscles">${pick('', 'All')}${pick('plan', 'In my plan')}${Object.entries(GROUPS).map(([g, t]) => pick(g, t)).join('')}</div>${(ui.group === 'plan' ? plan().order.map(k => [esc(plan().workouts[k].name), plan().workouts[k].items.map(i => i.ex).filter(x => LIB[x])]) : Object.entries(GROUPS).filter(([g]) => !ui.group || ui.group === g).map(([g, t]) => [t, Object.keys(LIB).filter(k => LIB[k].group === g)])).map(([t, l]) => `<div class="section"><h2>${t}</h2><div class="tiles">${l.map(tile).join('')}</div></div>`).join('')}</div>`;
  }
  function viewExercise(ex) {
    const x = info(ex), l = LIB[ex], act = ui.from === 'workout' && active(), use = planUse(ex), last = E.perfs(ex, sessions()).pop();
    const list = (a, c) => `<ul class="tips ${c}">${a.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
    return `<div class="stage"><button class="round" data-act="back" aria-label="Back">${U.icon('back')}</button>${still.matches && ui.fig === 'move' ? `<div class="two">${fig(ex, 0)}${fig(ex, 1)}</div>` : Figure.live(ex, ui.fig, true, esc(x.name))}<p class="hint">Drag to turn</p></div>
      <div class="seg" role="group" aria-label="Picture">${[['move', still.matches ? 'Both' : 'Moving'], ['0', 'Start'], ['1', 'End']].map(([v, t]) => `<button data-act="fig" data-v="${v}" aria-pressed="${String(ui.fig) === v}">${t}</button>`).join('')}</div>
      <div class="stack gap"><h1>${esc(x.name)}</h1><p class="tags">${l.main.map(m => `<span class="on">${esc(m)}</span>`).join(' ')} ${l.also.map(m => `<span>${esc(m)}</span>`).join(' ')}</p>
      ${hurts(ex) ? `<div class="note"><p><b>You reported pain here.</b> Nothing goes up until you say it feels fine. If it is severe or keeps coming back, see a doctor or physiotherapist.</p><button class="second gap" data-act="fine" data-ex="${esc(ex)}">It feels fine again</button></div>` : ''}
      ${last ? `<p class="note">Last time: <b class="num">${esc(setsText(last.sets))}</b></p>` : ''}${act ? '' : chart(ex)}
      <div class="section"><h2>Your note</h2>${X.noteLine(ex)}${X.noteAdd(ex)}</div>
      <div class="section"><h2>Setup</h2><p>${esc(l.setup)}</p></div><div class="section"><h2>Do this</h2>${list(l.cues, 'do')}</div><div class="section"><h2>Common mistakes</h2>${list(l.mistakes, 'dont')}</div>
      <div class="section"><h2>Make it fit you</h2><ul class="lifts"><li><b>Easier</b><p>${esc(l.easier)}</p></li><li><b>Harder</b><p>${esc(l.harder)}</p></li></ul></div>
      ${use.length && !act ? `<button class="second" data-act="ask-swap-plan" data-ex="${esc(ex)}" data-key="${esc(use[0])}">Swap it in ${esc(plan().workouts[use[0]].name)}</button>` : ''}</div>
      ${act ? `<div class="dock"><div>${dockRest(act)}<button class="big" data-act="back">Back to workout</button></div></div>` : ''}`;
  }

  // ---- runs ----
  const mmss = m => clock(Math.round(m * 60));
  const FELT = [['easy', 'Easy'], ['good', 'Good'], ['hard', 'Hard']];
  function viewRun() {
    const r = ui.run, last = E.runs(sessions()).filter(x => x.id !== r.id).pop();
    const field = (k, l, ph, m) => `<label class="field"><span>${l}</span><input data-run="${k}" type="text" inputmode="${m}" autocomplete="off" placeholder="${ph}" value="${esc(r[k])}"></label>`;
    return `<div class="page stack">${U.back('Back', 'run-back')}<h1>${r.id ? 'Edit run' : 'Log a run'}</h1>
      <div class="pair">${field('km', 'Distance, km', '5', 'decimal')}${field('min', 'Time, minutes', '30', 'text')}</div>
      <p class="small soft">Time can also be written as 28:30.</p>
      <h2>How hard did it feel?</h2><div class="rate flat">${FELT.map(([v, l], n) => `<button data-act="run-felt" data-v="${v}" aria-pressed="${r.felt === v}">${U.level(n + 1)}${l}</button>`).join('')}</div>
      <label class="field"><span>Day</span><input data-run="date" type="date" max="${today()}" value="${esc(r.date)}"></label>
      ${r.err ? `<p class="alert">${esc(r.err)}</p>` : ''}<button class="big" data-act="run-save">Save run</button>
      ${last ? `<p class="note">Last run: ${last.km} km in ${mmss(last.min)}, ${E.pace(last)} per km.</p>` : ''}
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
    return `<div class="page stack">${U.back('History', 'tab', 'data-tab="history"')}<h1>Muscles ${m.past ? 'last' : 'this'} week</h1><p class="soft">Hard sets, Monday to Sunday. A set counts as a half for muscles that only help.</p>
      ${Figure.map(Object.fromEntries(m.list.map(x => [x.id, shade(x.sets)])), 'aria-label="Body from the front and the back. Drag to turn. The same numbers are in the list below."')}<p class="hint">Front and back. Drag to turn</p>
      <div class="key">${SHADE.map(([, c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>
      ${m.low.length ? `<div class="note"><p><b>Little work in the last two weeks:</b> ${m.low.map(x => x.name.toLowerCase()).join(', ')}.</p>${m.low.slice(0, 2).map(x => x.ex ? `<button class="second gap" data-act="show" data-ex="${x.ex}">See ${esc(low(x.ex))}</button>` : '').join('')}<p class="small soft">Only worth fixing if you want to. Add one from the Plan tab.</p></div>` : ''}
      <ul class="lifts">${m.list.slice().sort((a, b) => b.sets - a.sets).map(x => `<li><p class="row"><b>${esc(x.name)}</b><span class="num">${half(x.sets)} set${x.sets > 1 || !x.sets ? 's' : ''}</span></p><i class="meter"><b style="width:${Math.min(100, x.sets / 12 * 100)}%"></b></i><p class="small soft">${x.last ? `Trained ${ago(x.last)}. ${x.ready ? 'Probably recovered' : 'Probably still recovering'}` : x.two ? 'Only as a helper so far' : 'Not trained yet'}</p></li>`).join('')}</ul>
      <p class="small soft">Recovery is an estimate from the days since you trained, nothing more. How you feel is a better guide.</p></div>`;
  }

  // ---- history ----
  function viewHistory() {
    const all = sessions(), done = [...E.doneSessions(all), ...E.runs(all)].sort((a, b) => a.date + a.startedAt < b.date + b.startedAt ? 1 : -1), gone = all.filter(s => s.deletedAt), top = E.heaviest(all);
    const mins = s => s.later || !s.endedAt ? 0 : Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 6e4);
    const month = d => fmtDay(d, { month: 'long', year: 'numeric' }), months = [...new Set(done.map(s => month(s.date)))];
    const row = s => s.type === 'run' ? `<button class="log" data-act="run-edit" data-id="${esc(s.id)}"><span><b>Run, ${s.km} km</b><span class="soft small"><span class="vh">${esc(fmtDay(s.date))}, </span>${mmss(s.min)}, ${E.pace(s)} per km${s.felt ? ', felt ' + s.felt : ''}</span></span>${U.day(s.date, 'run')}${U.icon('next', 'end')}</button>` : `<button class="log" data-act="open" data-id="${esc(s.id)}"><span><b>${esc(wname(s))}${{ short: ', short', mid: ', medium' }[s.mode] || ''}</b><span class="soft small"><span class="vh">${esc(fmtDay(s.date))}, </span>${nSets(E.setCount(s))}${mins(s) > 0 ? `, ${mins(s)} min` : ''}${top.has(s.id) ? '<span class="vh">, a heavier weight than ever before</span>' : ''}</span></span>${top.has(s.id) ? U.icon('star', 'gold') : ''}${U.day(s.date)}${U.icon('next', 'end')}</button>`;
    return `<div class="page stack"><h1>History</h1><div class="list">${X.monthRow()}${U.go('Muscle map', 'data-act="muscles"', 'muscles', 'Hard sets for each muscle this week')}${X.forgotRow()}</div>${done.length ? months.map(m => `<div class="section"><h2>${m}</h2><div class="list">${done.filter(s => month(s.date) === m).map(row).join('')}</div></div>`).join('') : `<div class="empty"><img src="img/icon.png" alt="" width="72" height="72"><p class="soft">Your finished workouts will be listed here, with every set.</p></div>`}
      ${gone.length ? `<details><summary>Removed (${gone.length})</summary>${gone.map(s => `<p>${s.type === 'run' ? 'Run' : esc(wname(s))}, ${esc(fmtDay(s.date))} <button class="plain" data-act="restore" data-id="${esc(s.id)}">Bring back</button></p>`).join('')}</details>` : ''}</div>`;
  }
  function viewDetail(s) {
    return `<div class="page stack">${U.back('History', 'tab', 'data-tab="history"')}<h1>${esc(wname(s))}</h1><p class="soft">${esc(fmtDay(s.date))}. Tap a set to correct it.</p>
      ${X.laterNote(s)}
      ${s.entries.filter(e => e.sets.length).map(e => { const i = s.entries.indexOf(e); return `<div class="note"><div class="headline"><b>${esc(info(e.ex).name)}</b><span class="small soft">${{ easy: 'Easy', good: 'Good', hard: 'Too hard' }[e.rating] || ''}</span></div>${chipRow(e.sets.map((x, j) => chip(s, i, j)))}</div>`; }).join('')}
      ${goOn(s)}<button class="plain danger" data-act="remove" data-id="${esc(s.id)}">Remove this workout</button></div>`;
  }

  // ---- settings ----
  const NUMBERS = [
    ['Rest', [['restLong', 'Big lifts, seconds', 15, 30, 300], ['restShort', 'Small lifts, seconds', 15, 15, 300], ['restPair', 'Between paired exercises', 5, 0, 120], ['restShortVersion', 'Longest rest in the short version', 15, 15, 180]]],
    ['Reps before the next weight', [['ceilLight', 'Up to 8 kg', 1, 8, 30], ['ceilMid', '10 to 14 kg', 1, 8, 30], ['ceilHeavy', '16 kg and up', 1, 6, 30], ['ceilBody', 'Without weight', 1, 8, 60], ['afterJumpReps', 'Fine right after moving up', 1, 3, 12]]],
    ['When it was easy', [['addRepsEasy', 'More reps next time', 1, 1, 5], ['spareReps', 'Reps past the target that count as easy', 1, 2, 10]]],
    ['After a break', [['comebackDays1', 'Days off before it gets lighter', 1, 7, 60], ['comebackPct1', 'Percent lighter', 5, 0, 50], ['comebackDays2', 'Days off for the bigger step', 1, 14, 120], ['comebackPct2', 'Percent lighter, bigger step', 5, 0, 60], ['comebackExtra', 'Fewer reps instead, if rounding cuts this many percent more', 5, 0, 100]]],
    ['Easier week', [['easyWeekSets', 'Sets per exercise in weeks 3 and 4', 1, 1, 5], ['dropLifts', 'Suggest after this many exercises drop twice', 1, 1, 10], ['easierAfterWeeks', 'Suggest after steady weeks', 1, 4, 26]]],
    ['Streak', [['spareEvery', 'Full weeks that earn a week off, 0 for never', 1, 0, 12], ['spareMax', 'Weeks off you can save up', 1, 0, 6]]],
    ['Warm-up and standing still', [['warmFrom', 'Light set first from this weight, kg', 2, 10, 32], ['stuckAfter', 'Suggest a change after sessions without progress', 1, 3, 12]]],
    ['Muscles', [['muscleMin', 'Point out fewer sets a week than', 1, 0, 10]]],
    ['Goal', [['goalSessions', 'Sessions', 1, 4, 200], ['sessionsPerWeek', 'Sessions for a full week', 1, 1, 6]]],
  ];
  const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const alertsOff = () => !Phone.on || Phone.alerts === 'on' ? '' : Phone.alerts === 'off' ? '<p class="alert">Alerts are turned off for this app, so a locked phone stays quiet.</p><button class="second" data-act="alerts-settings">Open iPhone Settings</button>' : Phone.alerts === 'undecided' ? '<button class="second" data-act="alerts">Allow alerts</button>' : '';
  // The iPhone's own time wheel
  const timeRow = (key, S) => `<label class="time"><span>Time</span><input type="time" data-time="${key}" value="${hhmm(S[key])}"></label>`;
  const viewCreatine = S => `<div class="section"><h2>Creatine</h2><p class="soft">A reminder every day at the time you choose, on rest days too.</p><div class="list">${U.toggle('Creatine reminder', S.creatine, 'creatine')}${S.creatine ? timeRow('creatineAt', S) : ''}</div></div>`;
  function viewReminders(S) {
    const nx = reminderList()[0];
    return `<div class="section"><h2>Workout reminders</h2><p class="soft">On the days in your plan, and only if you haven't trained yet. Never on Tuesday or Friday.</p><div class="list">${U.toggle('Reminders', S.remind, 'remind')}
      ${S.remind ? timeRow('remindAt', S) : ''}</div>${S.remind ? `${nx && Phone.alerts === 'on' ? `<p class="small soft">Next: ${fmtDay(nx.id)} at ${hhmm(S.remindAt)}, ${esc(nx.title.replace(/ (fits )?today$/, ''))}.</p>` : ''}` : ''}</div>`;
  }
  const backupAt = () => { const t = (Store.get('meta/backup') || {}).at; return typeof t === 'string' && !isNaN(Date.parse(t)) ? t : ''; };
  const lastBackup = () => backupAt() ? `Last backup ${fmtDay(E.localDate(new Date(backupAt())), { day: 'numeric', month: 'long' })}.` : 'No backup yet.';
  const backedUp = () => { Store.put('meta/backup', { at: new Date().toISOString() }); toast('Backup saved'); };
  // In the iPhone app the history is on the phone only, so say it now and then after a workout
  const backupHint = () => Phone.on && E.doneSessions(sessions()).filter(s => (s.endedAt || s.startedAt) > backupAt()).length >= 8 ? `<div class="note"><p><b>${backupAt() ? 'Time for a new backup.' : 'Save a backup.'}</b> Your history is on this phone only. Two taps, for example to iCloud Drive.</p><button class="second gap" data-act="export">Export a backup</button></div>` : '';
  const numberGroups = (groups, S) => groups.map(([h, rows]) => `<div class="section"><h2>${h}</h2><div class="list">${rows.map(([k, l, by]) => `<div class="setting"><span>${l}</span><button data-act="num" data-k="${k}" data-n="${-by}" aria-label="${l}, less">−</button><b>${S[k]}</b><button data-act="num" data-k="${k}" data-n="${by}" aria-label="${l}, more">+</button></div>`).join('')}</div></div>`).join('');
  function viewNumbers() {
    return `<div class="page stack">${U.back('Settings', 'tab', 'data-tab="settings"')}<h1>Numbers</h1><p class="soft">Every suggestion in the app follows these. Change them as you like.</p>${numberGroups(NUMBERS.slice(1), settings())}<button class="second gap" data-act="reset-num">Use the original numbers</button><p class="small soft">This also puts the rest times back.</p></div>`;
  }
  function viewSettings() {
    const S = settings(), st = Store.status();
    const text = Phone.on && st !== 'risk' ? st === 'local' ? 'Your phone is not saving properly. Export a backup, then restart the app.' : 'Everything is saved on this phone only. Export a backup now and then, because deleting the app deletes your history.' : { cloud: 'Everything is saved on this phone and in your private online copy.', phone: 'Saved on this phone. The online copy is catching up.', local: 'Saved on this phone only. The online copy is not available right now.', risk: 'Not saved: this browser is blocking storage. Export a backup now.' }[st];
    return `<div class="page stack"><h1>Settings</h1><p class="${st === 'risk' ? 'alert' : 'note'}">${text}</p>
      <div class="section"><h2>Backup</h2><p class="soft">${(n => `${n} workout${n === 1 ? '' : 's'}`)(E.doneSessions(sessions()).length)}. ${lastBackup()} Importing only adds or updates; it never erases.</p>${Store.damaged.length ? `<p class="small soft">${Store.damaged.length === 1 ? 'One saved item is' : `${Store.damaged.length} saved items are`} damaged and can't be shown. It is kept, and goes along in the backup.</p>` : ''}<button class="second" data-act="export">Export a backup</button><button class="second" data-act="import">Import a backup</button></div>
      ${numberGroups(NUMBERS.slice(0, 1), S)}
      <div class="section"><h2>Rest alert</h2><p class="soft">${Phone.on ? 'Three beeps when rest is over, also over music. With the phone locked you get an alert on the screen. If silent mode is on, a locked phone only vibrates.' : 'Three beeps when rest is over. If you hear nothing, turn off silent mode.'}</p>${alertsOff()}<div class="list">${U.toggle('Sound', S.sound, 'sound')}${U.go('Play the beeps', 'data-act="test-sound"')}</div></div>
      ${Phone.on ? '<div class="section"><h2>On the Lock Screen</h2><p class="soft">During a workout the Lock Screen shows the rest timer and your next set. iPhones with a Dynamic Island show it there too. You can turn that off under Live Activities in the iPhone settings for this app.</p></div>' : ''}
      ${Phone.on ? viewReminders(S) + viewCreatine(S) : ''}
      <div class="section"><h2>Order</h2><p class="soft">Reorders the later exercises so you adjust the dumbbells less.</p><div class="list">${U.toggle('Fewer weight changes', S.fewChanges, 'few-changes')}</div></div>
      <div class="section"><h2>Suggestions</h2><div class="list">${U.go('Change the numbers', 'data-act="numbers"', 'settings', 'When weights go up, breaks, easier weeks, goal')}</div></div>
      ${Phone.on ? '' : `<div class="section"><h2>On your iPhone</h2><ul class="tips"><li>The rest timer can't beep while the phone is locked. It keeps counting and is right when you unlock.</li><li>${lockState === 'yes' ? 'The app keeps your screen on during a workout.' : 'If the screen turns off mid-workout, set Settings, Display & Brightness, Auto-Lock to 5 minutes.'}</li><li>For an alert with the phone locked, tell Siri "set a timer for 90 seconds".</li><li>This web version can't send reminders. The iPhone app can, for workouts and for creatine.</li></ul></div>`}</div>`;
  }

  // ---- sheets ----
  function importText(r) {
    const work = l => l.filter(p => p.startsWith('sessions/') && (r.b.docs[p].type === 'run' || r.b.docs[p].entries.some(e => e.sets.length))).length, n = work(r.add), m = work(r.newer), own = [...r.add, ...r.newer].some(p => /^meta\/(plan|settings)$/.test(p)), all = [n && `${n} workout${n > 1 ? 's' : ''} will be added`, m && `${m} will be updated`, own && 'your plan and settings come along'].filter(Boolean).join(', ');
    return r.add.length + r.newer.length ? `${(all || 'Small changes will be added').replace(/^./, c => c.toUpperCase())}.${r.same.length ? ' The rest is already here.' : ''}` : 'Everything in this backup is already here.';
  }
  function viewSheet() {
    const k = ui.sheet; if (!k) return '';
    const wrap = h => `<div class="panel" role="dialog" aria-modal="true" tabindex="-1">${/data-act="close"/.test(h) ? '' : `<button class="round x" data-act="close" aria-label="Close">${U.icon('close')}</button>`}${h}</div>`, close = '';
    const kgGrid = v => `<div class="grid kg">${LADDER.map(w => `<button data-act="set-kg" data-n="${w}" class="${w === v ? 'on' : ''}">${w}</button>`).join('')}</div>`;
    const repGrid = v => `<div class="grid">${Array.from({ length: 30 }, (_, i) => i + 1).map(w => `<button data-act="set-reps" data-n="${w}" class="${w === v ? 'on' : ''}">${w}</button>`).join('')}</div>`;
    if (X.sheets[k.type]) return wrap(X.sheets[k.type](k) + close);
    if (k.type === 'kg') return wrap(`<h2>Weight, kg</h2>${kgGrid(k.kg)}${close}`);
    if (k.type === 'reps') return wrap(`<h2>Reps</h2>${repGrid(k.reps)}${close}`);
    if (k.type === 'edit') return wrap(`<h2>Correct set ${k.s + 1}</h2>${k.kg ? dial('ekg', k.kg, 'kg') : ''}${dial('ereps', k.reps, 'reps')}<button class="big" data-act="save-set">Save</button>${Store.get('sessions/' + k.id).status === 'done' ? '<button class="second" data-act="copy-set">Add another set like this</button>' : ''}<button class="plain danger" data-act="del-set">Delete this set</button>${close}`);
    if (k.type === 'swap') {
      const inUse = k.e != null ? active().entries.map(e => e.ex) : plan().workouts[k.key].items.map(i => i.ex), name = low(k.ex);
      if (k.to) return wrap(`<h2>${esc(info(k.to).name)} instead of ${esc(name)}</h2>${k.e != null ? '<button class="big" data-act="swap-today">Just today</button>' : ''}${plan().workouts[k.key] ? `<button class="${k.e != null ? 'second' : 'big'}" data-act="swap-always">${k.e != null ? 'From now on' : 'Change my plan'}</button>` : ''}<p class="soft small">Your history for both is kept.</p><button class="plain" data-act="swap-to" data-ex="">Other choices</button>`);
      return wrap(`<h2>Same muscles as ${esc(name)}</h2>${E.alternatives(k.ex, inUse, LIB).length ? '' : '<p class="soft">Nothing else here trains the same muscles.</p>'}<div class="list">${E.alternatives(k.ex, inUse, LIB, k.all ? 20 : 3, pain()).map(a => `<button class="card" data-act="swap-to" data-ex="${a}">${Figure.thumb(a)}<span><b>${esc(info(a).name)}</b><span class="small soft">${esc(LIB[a].why)}${hurts(a) ? ' You reported pain here.' : ''}</span></span></button>`).join('')}</div>${!k.all && E.alternatives(k.ex, inUse, LIB, 20).length > 3 ? '<button class="second" data-act="swap-all">Show more</button>' : ''}${close}`);
    }
    if (k.type === 'move') { const name = plan().workouts[k.key].name, now = E.upcoming(sessions(), today(), plan(), settings(), moves()).find(x => x.workout === k.key)?.date; return wrap(`<h2>Move ${esc(name)} to</h2><div class="list">${E.moveDays(sessions(), today(), plan(), settings(), moves(), k.key).filter(x => x.date !== now).map(x => U.pickDay(x.date, `data-act="move" data-key="${esc(k.key)}" data-to="${x.date}"`, x.close ? 'Next to another session, so take it easy' : inDays(x.date))).join('')}</div>${moves()[k.key] ? `<button class="plain" data-act="unmove" data-key="${esc(k.key)}">Back to the planned day</button>` : ''}${close}`); }
    if (k.type === 'day') return wrap(`<h2>${esc(plan().workouts[k.key].name)} is usually on</h2><div class="opts">${[0, 2, 3, 5, 6].map(d => { const taken = plan().order.some(o => o !== k.key && [0, 1, 6].includes(Math.abs((plan().workouts[o].day ?? 0) - d))); return `<button data-act="day" data-key="${esc(k.key)}" data-n="${d}" aria-pressed="${plan().workouts[k.key].day === d}" ${taken ? 'disabled' : ''}>${DAYS[d]}</button>`; }).join('')}</div><p class="small soft">Greyed out days are too close to another workout.</p>${close}`);
    if (k.type === 'item') { const items = plan().workouts[k.key].items, it = items[k.i], b = (a, t, c = 'second') => `<button class="${c}" data-act="item" data-do="${a}">${t}</button>`; return wrap(`<h2>${esc(info(it.ex).name)}</h2>${E.moveItem(items, k.i, -1) !== items ? b('up', 'Move up') : ''}${E.moveItem(items, k.i, 1) !== items ? b('down', 'Move down') : ''}${b('swap', 'Swap for another')}${it.pair ? b('unpair', 'Stop alternating') : k.i < items.length - 1 && !items[k.i + 1].pair ? b('pair', `Alternate with ${esc(low(items[k.i + 1].ex))}`) : ''}${b('show', 'How to do it')}${items.length > 1 ? b('remove', 'Remove from the plan', 'plain danger') : ''}${close}`); }
    if (k.type === 'add') { const use = plan().workouts[k.key].items.map(i => i.ex); return wrap(`<h2>Add to ${esc(plan().workouts[k.key].name)}</h2>${Object.entries(GROUPS).map(([g, t]) => { const l = Object.keys(LIB).filter(x => LIB[x].group === g && !use.includes(x)); return l.length ? `<h3>${t}</h3><div class="list">${l.map(x => `<button class="card" data-act="add" data-ex="${x}">${Figure.thumb(x)}<b>${esc(info(x).name)}</b></button>`).join('')}</div>` : ''; }).join('')}${close}`); }
    if (k.type === 'pain') return wrap(`<h2>Stop ${esc(low(active().entries[k.e].ex))} for now</h2><p>The app won't suggest more weight or reps for it until you say it feels fine.</p><p class="note"><b>See a doctor or physiotherapist</b> if the pain is severe, or if it doesn't go away.</p><button class="big" data-act="pain-swap">Swap to another exercise</button><button class="second" data-act="pain-skip">Skip it today</button><button class="second" data-act="pain-go">I'll go on, lighter</button><button class="plain" data-act="close">Close, nothing hurts</button>`);
    if (k.type === 'finish') { const s = active(), n = s ? E.setCount(s) : 0; return wrap(`<h2>${n ? `Finish with ${nSets(n)}?` : 'Nothing logged yet'}</h2><p class="soft">${n ? 'Everything you logged is kept.' : 'You can cancel and start whenever you like.'}</p>${n ? '<button class="big" data-act="finish">Finish workout</button>' : '<button class="big" data-act="cancel">Cancel this workout</button>'}<button class="second" data-act="close">Keep going</button>`); }
    if (k.type === 'export') return wrap(`<h2>Your backup</h2><p class="soft">Copy this text and save it in Notes or a file.</p><textarea id="backup" readonly>${esc(k.text)}</textarea><button class="big" data-act="copy">Copy</button>${close}`);
    if (k.type === 'import') return wrap(`<h2>Import a backup</h2>${k.r ? `${k.r.cut ? '<p class="alert">The end of this backup is missing. Everything before that can still be brought in.</p>' : ''}<p>${importText(k.r)}${k.r.bad.length ? ` <b>${k.r.bad.length === 1 ? '1 is' : `${k.r.bad.length} are`} damaged and will be left out.</b>` : ''}</p>${k.r.add.length + k.r.newer.length ? '<button class="big" data-act="do-import">Import</button>' : ''}` : `<label class="second" style="display:grid;place-items:center">Choose a file<input id="file" type="file" accept=".json,application/json,text/plain" style="position:absolute;opacity:0;width:1px;height:1px"></label><p class="soft">Or paste the backup text:</p><textarea id="paste"></textarea><button class="second" data-act="read-paste">Read the text</button>`}${k.err ? `<p class="alert">${esc(k.err)}</p>` : ''}${close}`);
    return '';
  }

  // ---- render ----
  // If a screen can't be drawn, the history must still be within reach
  function render() {
    try { draw(); render.bad = false; } catch (e) {
      (window.reportError || console.error)(e); const out = ui.sheet && ui.sheet.type === 'export' ? viewSheet() : ''; if (!out) ui.sheet = null; if (!render.bad) { render.bad = true; ui.view = null; }
      $('sheet').innerHTML = render.sh = out; $('app').innerHTML = render.h = '<div class="page stack"><h1>This screen can\'t be shown</h1><p>Everything you logged is still saved.</p><button class="big" data-act="tab" data-tab="today">Go to Today</button><button class="second" data-act="export">Export a backup</button></div>';
    }
  }
  // New HTML must not make VoiceOver or the keyboard lose their place
  function fill(box, h) {
    const a = document.activeElement, d = box.contains(a) && a.dataset.act ? a.dataset : null, old = box.querySelector('.live'); box.innerHTML = h; Figure.keep(old, box.querySelector('.live')); if (!d) return;
    const to = [...box.querySelectorAll('[data-act]')].find(b => Object.keys(d).every(k => b.dataset[k] === d[k])); if (to) to.focus({ preventScroll: true });
  }
  function draw() {
    const act = active(); let h;
    if (ui.view === 'workout' && !act) ui.view = null;
    if (!Store.loaded && !Store.hasLocal && !ui.waited) h = '<p class="loading">Getting your history…</p>';
    else if (ui.view === 'exercise') h = viewExercise(ui.ex);
    else if (ui.view === 'gen') h = viewGen();
    else if (ui.view === 'run' && ui.run) h = viewRun();
    else if (ui.view === 'month') h = X.viewMonth();
    else if (ui.view === 'muscles') h = viewMuscles();
    else if (ui.view === 'numbers') h = viewNumbers();
    else if (ui.view === 'workout') h = viewWorkout(act);
    else if (ui.view === 'finish') h = viewFinish(Store.get('sessions/' + ui.id));
    else if (ui.view === 'detail') h = viewDetail(Store.get('sessions/' + ui.id));
    else h = { today: viewToday, plan: viewPlan, library: viewLibrary, history: viewHistory, settings: viewSettings }[ui.tab]();
    if (h !== render.h) fill($('app'), render.h = h);
    document.body.classList.toggle('working', ui.view === 'workout' || (ui.view === 'exercise' && ui.from === 'workout'));
    const n = [['today', 'Today'], ['plan', 'Plan'], ['library', 'Exercises'], ['history', 'History'], ['settings', 'Settings']].map(([k, l]) => `<button data-act="tab" data-tab="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><i>${U.icon(k)}</i>${l}</button>`).join('');
    if (n !== render.n) $('nav').innerHTML = render.n = n;
    const sh = viewSheet(); if (sh !== render.sh) { $('sheet').classList.toggle('opens', !render.sh); fill($('sheet'), render.sh = sh); const p = $('sheet').firstElementChild; if (p && $('sheet').classList.contains('opens')) p.focus({ preventScroll: true }); }
    if (ui.view === 'workout' && !act.warm) setTimeout(() => Figure.prepare(act.entries[0].ex), 700);
    clockStrip(); tick();
  }
  // The strip behind the clock is gold or white over the rack or the figure, and cream when they have scrolled away
  const clockHeight = () => parseFloat(getComputedStyle(document.body, '::before').height) || 0;
  function clockStrip() { const x = document.querySelector('.rack,.stage'); document.body.classList.toggle('past', !!x && x.getBoundingClientRect().bottom < clockHeight()); }
  addEventListener('scroll', clockStrip, { passive: true });
  const sheet = s => { ui.sheet = s; render(); };
  function draft(f) { const s = active(), cur = E.current(s.entries, ui.focus), d = { ...draftFor(s, cur) }; f(d); edit(s.id, x => x.draft = d); }
  async function exportBackup() {
    const text = Store.exportText(), name = `training-backup-${today()}.json`;
    if (Phone.on) { try { if (await Phone.call('share', { file: name, text })) backedUp(); return; } catch { return sheet({ type: 'export', text }); } }
    let dl = null; try { dl = window.claude && window.claude.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(r, 3000, null))]) : null; } catch { }
    if (dl) { try { await dl.save({ filename: name, data: text }); backedUp(); return; } catch { } }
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
    'del-set': () => { const k = ui.sheet, was = Store.clone(Store.get('sessions/' + k.id).entries[k.e].sets[k.s]); ui.sheet = null; edit(k.id, s => { s.entries[k.e].sets.splice(k.s, 1); s.draft = null; }); toast('Set deleted', () => edit(k.id, s => { s.entries[k.e].sets.splice(k.s, 0, was); s.draft = null; })); },
    'copy-set': () => { const k = ui.sheet; ui.sheet = null; edit(k.id, s => s.entries[k.e].sets.push({ kg: k.kg, reps: k.reps, at: new Date(lastAt(s) + 1000).toISOString() })); toast('Set added'); },
    undo: () => { const f = undo; $('toast').className = ''; undo = null; if (f) f(); },
    'go-on': d => { edit(d.id, s => { s.status = 'active'; delete s.endedAt; }); ui.focus = null; ACT.resume(); scrollTo(0, 0); },
    rate: d => edit(active().id, s => s.entries[d.e].rating = d.v),
    'no-rate': () => edit(active().id, s => toRate(s).forEach(i => s.entries[i].noRate = true)),
    'add-set': d => { ui.focus = +d.e; edit(active().id, s => { const e = s.entries[d.e]; e.extra = E.planned(e) - e.target.sets.length + 1; }); },
    skip: d => { const s = active(), was = Store.clone(s.entries[d.e]); ui.focus = null; edit(s.id, s => { const e = s.entries[d.e]; if (e.sets.length) e.cut = e.noRate = true; else e.skipped = true; s.draft = null; }); scrollTo(0, 0); toast(`Skipped ${info(was.ex).name.toLowerCase()}`, () => { const a = active(); if (a && a.id === s.id && a.entries[d.e].ex === was.ex) { ui.focus = +d.e; edit(a.id, x => { x.entries[d.e] = was; x.draft = null; }); scrollTo(0, 0); } }); },
    unskip: d => { ui.focus = +d.e; edit(active().id, s => { const e = s.entries[d.e]; e.skipped = false; if (e.cut) delete e.cut, delete e.noRate; s.draft = null; }); scrollTo(0, 0); },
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
    group: d => { const x = document.querySelector('.strip').scrollLeft; ui.group = d.v; render(); const s = document.querySelector('.strip'); s.scrollLeft = x; scrollTo(0, Math.min(scrollY, scrollY + s.previousElementSibling.getBoundingClientRect().bottom - clockHeight())); },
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
    numbers: () => { ui.view = 'numbers'; scrollTo(0, 0); render(); },
    'reset-num': () => { const o = { ...Store.get('meta/settings') }; NUMBERS.flatMap(x => x[1]).forEach(([k]) => delete o[k]); Store.put('meta/settings', o); toast('Original numbers are back'); },
    sound: () => Store.put('meta/settings', { ...Store.get('meta/settings'), sound: settings().sound ? 0 : 1 }),
    'test-sound': () => { wakeAudio(); setTimeout(beep, 120); },
    export: exportBackup,
    alerts: () => Phone.ask().then(render),
    'alerts-settings': () => Phone.call('settings'),
    remind: () => { Store.put('meta/settings', { ...Store.get('meta/settings'), remind: settings().remind ? 0 : 1 }); if (Phone.alerts === 'undecided') Phone.ask().then(render); },
    creatine: () => { Store.put('meta/settings', { ...Store.get('meta/settings'), creatine: settings().creatine ? 0 : 1 }); if (Phone.alerts === 'undecided') Phone.ask().then(render); },
    import: () => sheet({ type: 'import' }),
    copy: async () => { const t = $('backup'); try { await navigator.clipboard.writeText(t.value); backedUp(); toast('Copied'); } catch { t.focus(); t.select(); toast('Select all and copy'); } },
    'read-paste': () => readText($('paste').value),
    'do-import': () => { Store.applyBackup(ui.sheet.r); ui.sheet = null; render(); toast('Backup imported'); },
    close: () => sheet(null),
  };
  Object.assign(ACT, X.acts);
  let turned = { at: -1e4 }, touched = false;
  addEventListener('click', ev => {
    touched = true;
    if (ev.target.id === 'sheet') return sheet(null);
    const b = ev.target.closest('[data-act]'); if (!b) return;
    // These bring new buttons to the same place, so the second half of a double tap is not a choice.
    // timeStamp is when the finger touched, also when drawing the new screen took longer than the double tap
    const act = b.dataset.act, now = ev.timeStamp; if (ev.detail && now - turned.at < 400 && Math.hypot(ev.clientX - turned.x, ev.clientY - turned.y) < 44) return;
    if (['warm', 'log', 'start', 'resume', 'finish', 'rate', 'skip', 'rest-skip'].includes(act)) turned = { at: now, x: ev.clientX, y: ev.clientY };
    // A double tap must never log the same set twice
    if (b.dataset.act === 'log') { const t = ev.timeStamp; if (t - (log.t || -1e4) < 600) return; log.t = t; }
    ACT[b.dataset.act](b.dataset);
  });
  // Fingers: a sheet can be pulled down to close it, and in the iPhone app a swipe from the left edge goes back.
  // Not from the set you are doing: a hand on the phone must not take you out of the workout.
  let pull = null, swipe = null; const box = $('sheet');
  box.addEventListener('touchstart', ev => { const p = ev.target.closest('.panel'), t = ev.touches[0]; pull = p && ev.touches.length === 1 && p.scrollTop <= 0 && !ev.target.closest('input,textarea') ? { p, x: t.clientX, y: t.clientY, by: 0, on: false } : null; }, { passive: true });
  box.addEventListener('touchmove', ev => {
    if (!pull) return; const t = ev.touches[0], y = t.clientY - pull.y;
    if (!pull.on) { if (y < -4 || Math.abs(t.clientX - pull.x) > Math.max(8, y)) { pull = null; return; } if (y < 8) return; pull.on = true; }
    ev.preventDefault(); pull.by = Math.max(0, y); pull.p.style.transform = `translateY(${pull.by}px)`;
  }, { passive: false });
  const letGo = close => { const x = pull; pull = null; if (!x || !x.on) return; if (close && x.by > 90) sheet(null); else x.p.style.transform = ''; };
  box.addEventListener('touchend', () => letGo(true)); box.addEventListener('touchcancel', () => letGo(false));
  addEventListener('touchstart', ev => { const t = ev.touches[0]; swipe = Phone.on && !ui.sheet && ev.touches.length === 1 && t.clientX < 24 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
  addEventListener('touchend', ev => { const t = ev.changedTouches[0], s = swipe; swipe = null; if (!s || t.clientX - s.x < 70 || Math.abs(t.clientY - s.y) > 60) return; const b = document.querySelector('#app .back:not([data-act=leave]),#app [data-act=back]'); if (b) b.click(); });
  addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.run; if (k && ui.run) ui.run[k] = ev.target.value; });
  addEventListener('change', ev => { const time = ev.target.dataset.time && /^(\d\d):(\d\d)/.exec(ev.target.value); if (time) Store.put('meta/settings', { ...Store.get('meta/settings'), [ev.target.dataset.time]: time[1] * 60 + +time[2] }); if (ev.target.id === 'file' && ev.target.files[0]) ev.target.files[0].text().then(readText); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (ui.view === 'workout') stayAwake(); render(); comeBack(); } else syncAlerts(); });
  addEventListener('phone-opened', comeBack);
  // Saving in the background must never take the keyboard away while you type
  const quiet = () => { const a = document.activeElement; if (!(a && a.dataset && (a.dataset.run || a.dataset.time))) render(); };
  addEventListener('focusout', ev => { if (ev.target.dataset && ev.target.dataset.time) setTimeout(quiet); });
  Store.subscribe(quiet); Store.subscribe(syncAlerts);
  setTimeout(() => { ui.waited = true; quiet(); }, 10000);
  // Text as large as in the iPhone's own settings (Display, Text Size). 17 is the standard size there.
  function textSize() {
    const t = document.createElement('i'); t.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden'; document.body.append(t);
    const px = parseFloat(getComputedStyle(t).fontSize) || 17; t.remove();
    const zoom = CSS.supports('font', '-apple-system-body') ? Math.max(1, Math.min(1.25, px / 17)) : 1;
    document.documentElement.style.setProperty('--zoom', zoom); document.documentElement.classList.toggle('large', zoom > 1.05);
  }
  textSize(); document.addEventListener('visibilitychange', textSize);
  const ready = Store.init(); backToSet(); // the copy in this browser is there at once
  ready.then(() => { if (!touched) backToSet(); return comeBack(); });
}
