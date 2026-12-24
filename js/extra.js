// Extra screens and lines around the main app: weeks off, "Not today?", your own notes, records as you log, warm-up sets,
// the month page, exercises that stand still, and a workout you forgot to log. The rules are in engine.js.
// Saved: meta/notes { ex: { text, at } }, meta/seen { month, hint: day, stuck: { ex: day } }.
const Extra = h => {
  const { E, ui, esc, info, low, today, settings, sessions, plan, pain, upNext, moves, fmtDay, inDays, amount, planUse, toast, render, sheet, open, start } = h, U = UI;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const monthName = (m, year) => fmtDay(m + '-15', { month: 'long', ...(year ? { year: 'numeric' } : {}) });
  const seen = () => Store.get('meta/seen') || {}, note = ex => { const n = (Store.get('meta/notes') || {})[ex]; return n && typeof n.text === 'string' ? n.text : ''; };
  const hadMonth = m => sessions().some(s => E.month(s.date) === m && s.status === 'done' && !s.deletedAt && (s.type === 'run' || E.setCount(s)));

  // ---- the 16 and the streak ----
  // For the rack: 16 dumbbells for each round. The full rounds before this one stay on the rack.
  const filled = total => { const S = settings(), r = E.round(total, S); return (r.n - 1) * 16 + Math.floor(r.done / S.goalSessions * 16); };
  const countLine = total => { const S = settings(), r = E.round(total, S); return `${r.n > 1 ? `Round ${r.n}: ` : ''}${r.done} of ${S.goalSessions}${r.n > 1 ? '' : ' sessions'}`; };
  const spareLine = st => st.now && st.spare ? `You have ${plural(st.spare, 'week')} off saved, so a quiet week won't end the streak.` : '';
  // The last set of a round of 16
  function goalText(total) {
    const S = settings(), r = E.round(total, S); if (!total || !r.full) return null;
    const first = E.counted(sessions(), S)[(r.n - 1) * S.goalSessions], w = first ? Math.floor(E.daysBetween(E.weekStart(first.date), today()) / 7) + 1 : 0;
    return { title: 'The rack is full.', text: `${total} sessions, you did it. ${r.n === 1 ? 'That was the goal you set at the start' : `That was round ${r.n}`}${w && w <= S.goalWeeks ? `, and it took you ${plural(w, 'week')}` : ''}. The next session starts round ${r.n + 1}, in a new colour. Everything you did stays in your history.` };
  }

  // One line at the top of Today, when nothing more important is there
  function hello(st, d) {
    if (st.now && !st.thisWeek && st.saved.includes(E.addDays(E.weekStart(d), -7))) return `<p class="note"><b>Your ${st.now}-week streak goes on.</b> Last week used a week off you had saved.</p>`;
    return '';
  }
  // Further down on Today: last month, in the first week of a new one until you have seen it, and an exercise that stands still
  function monthTip(d) {
    const last = E.addMonths(E.month(d), -1);
    return +d.slice(8) <= 7 && seen().month !== last && hadMonth(last) ? `<div class="list">${U.go(`Look back at ${monthName(last)}`, `data-act="month" data-m="${last}"`, 'plan')}</div>` : '';
  }
  // At most one hint every four weeks here, whatever you answered. The month page has the others.
  const stillTip = d => { const ex = E.daysBetween(seen().hint || '2000-01-01', d) >= settings().stuckPause && still(d)[0]; return ex ? stillNote(ex) : ''; };

  // ---- another day ----
  const later = (nx, d) => nx.date === d && !nx.doneToday ? `<button class="plain" data-act="later" data-key="${esc(nx.workout)}">Not today?</button>` : '';
  function laterSheet(k) {
    const S = settings(), d = today(), name = plan().workouts[k.key].name, nx = upNext(d), now = nx.date === d && !nx.doneToday;
    const days = E.moveDays(sessions(), d, plan(), S, moves(), k.key).filter(x => x.date !== d && x.date !== nx.date).slice(0, 5);
    const min = E.minutes(E.build(k.key, 'short', sessions(), d, plan(), S, pain()), 'short', S);
    return `<h2>${now ? 'No problem' : `Move ${esc(name)}`}</h2>${now ? `<button class="big" data-act="later-short" data-key="${esc(k.key)}">Short version now, ${min} min</button><p class="soft">It counts in full. Or pick another day:</p>` : ''}<div class="list">${days.map(x => U.pickDay(x.date, `data-act="move" data-key="${esc(k.key)}" data-to="${x.date}"`, x.close ? 'Next to another session, so take it easy' : inDays(x.date))).join('')}</div>`;
  }

  // ---- Saturday ----
  function saturday(nx, d) {
    const x = nx.doneToday ? null : E.extra(sessions(), d, LIB, plan(), settings(), pain()), list = x && x.muscles.map(m => m.toLowerCase());
    return `<div class="note gap"><p><b>Saturday is a free extra.</b> An easy run or a short workout if you feel like it. Resting is just as good.</p>${x && x.entries.length ? `<button class="second gap" data-act="extra">Extra workout, ${x.minutes} min</button><p class="small soft gap">${esc(list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0]).replace(/^./, c => c.toUpperCase())}, which got the least work lately. Nothing heavy.</p>` : ''}</div>`;
  }

  // ---- while training ----
  const noteLine = ex => note(ex) ? `<button class="own" data-act="note" data-ex="${esc(ex)}" aria-label="Your note: ${esc(note(ex))}. Edit">${esc(note(ex))}</button>` : '';
  const noteAdd = ex => note(ex) ? '' : `<button class="plain" data-act="note" data-ex="${esc(ex)}">Add your own note</button>`;
  const noteSheet = k => `<h2>Your note for ${esc(low(k.ex))}</h2><p class="soft">Shown every time you do it. For example your bench setting.</p><textarea id="note" maxlength="140" aria-label="Your note">${esc(note(k.ex))}</textarea><button class="big" data-act="note-save" data-ex="${esc(k.ex)}">Save</button>`;
  function warmLine(s, cur) {
    const w = cur.set ? null : E.warmup(s.entries, cur.e, LIB, settings(), s.mode); if (!w) return '';
    return `<p class="small light"><b>Light set first:</b> ${w.reps} easy reps with ${w.kg} kg${w.ready ? ', which is on your dumbbells now' : ''}. Don't log it.</p>`;
  }
  // Said the moment the set is logged
  function logged(s, i) {
    const r = E.newRecord(s, i, sessions());
    if (r) toast(r.kind === 'weight' ? `New record: ${amount(r)}, your heaviest yet` : `New record: ${amount(r)}`, null, 'star');
  }

  // ---- exercises that stand still ----
  const still = d => E.stuck(sessions(), d, settings(), seen().stuck || {}, pain()).filter(ex => planUse(ex).length && LIB[ex]);
  const stillNote = ex => `<div class="note"><p><b>${esc(info(ex).name)} has stood still for ${settings().stuckAfter} sessions.</b> That happens to everyone. A similar exercise for a few weeks can get it moving again.</p><div class="pair" style="margin-top:10px"><button class="second" data-act="stuck-swap" data-ex="${esc(ex)}" data-key="${esc(planUse(ex)[0])}">See swaps</button><button class="second" data-act="stuck-keep" data-ex="${esc(ex)}">Keep it</button></div></div>`;

  // ---- month ----
  function viewMonth() {
    const S = settings(), d = today(), now = E.month(d), m = ui.month || now, all = sessions(), x = E.monthReport(all, m, S), prev = E.monthReport(all, E.addMonths(m, -1), S), g = E.strength(all);
    const first = all.filter(s => s.status === 'done' && !s.deletedAt).map(s => E.month(s.date)).sort()[0] || now, name = monthName(E.addMonths(m, -1));
    // Only ever says "more than", never "less than"
    const more = [[x.sessions - prev.sessions, n => plural(n, 'session')], [x.sets - prev.sets, n => plural(n, 'set')], [Math.round(x.km - prev.km), n => `${n} km of running`]].filter(([n]) => n > 0).map(([n, t]) => t(n));
    const against = prev.sets || prev.runs ? more : [];
    const cell = c => !c ? '<i></i>' : `<i class="${c.lift ? 'on' : c.run ? 'ran' : ''}${c.date === d ? ' now' : ''}"${c.lift || c.run ? ` role="img" aria-label="${fmtDay(c.date)}: ${c.lift ? 'workout' : 'run'}"` : ''}>${+c.date.slice(8)}</i>`;
    const go = (to, t) => `<button class="second" data-act="month" data-m="${to}">${t}</button>`;
    return `<div class="page stack">${U.back('History', 'tab', 'data-tab="history"')}<h1>${monthName(m, m.slice(0, 4) !== now.slice(0, 4))}</h1>
      <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(t => `<b>${t}</b>`).join('')}<b></b>${x.weeks.map(w => w.days.map(cell).join('') + (w.full ? '<i class="full" role="img" aria-label="Full week">✓</i>' : '<i></i>')).join('')}</div>
      <p class="small soft">Blue is a workout${x.runs ? ', the outline is a run' : ''}. ✓ is a week with ${S.sessionsPerWeek} sessions.</p>
      ${x.sessions ? U.stats([[x.sessions, `session${x.sessions > 1 ? 's' : ''}`], [x.sets, 'sets'], x.minutes && (x.minutes < 90 ? [x.minutes, 'minutes'] : [Math.round(x.minutes / 6) / 10, 'hours'])]) : ''}
      ${x.sets || x.runs ? `<p>${x.kg ? `You lifted <b>${Math.round(x.kg).toLocaleString('en-GB')} kg</b> in total. ` : ''}${x.runs ? `${plural(x.runs, 'run')}, ${x.km} km. ` : ''}${against.length ? `${against.slice(0, 2).join(' and ')} more than in ${name}.` : ''}</p>` : '<p class="soft">Nothing here yet.</p>'}
      ${x.better.length ? `<div class="section"><h2>What got stronger</h2><ul class="lifts">${x.better.slice(0, 6).map(b => `<li><p class="row"><b>${esc(info(b.ex).name)}</b><span class="num">${amount(b.to)}</span></p><p class="small soft">Up from ${amount(b.from)}</p></li>`).join('')}</ul></div>` : ''}
      ${m === now && g.n >= 2 && g.pct >= 1 ? `<div class="section"><h2>Since you started</h2><p><b>About ${g.pct}% stronger</b>, on average over ${g.n} exercises.</p><p class="small soft">An estimate from weight and reps together, for exercises you did at least 3 times.</p></div>` : ''}
      ${m === now ? still(d).slice(0, 2).map(stillNote).join('') : ''}
      <div class="pair">${m > first ? go(E.addMonths(m, -1), monthName(E.addMonths(m, -1))) : '<span></span>'}${m < now ? go(E.addMonths(m, 1), monthName(E.addMonths(m, 1))) : ''}</div></div>`;
  }

  // ---- a workout you forgot to log ----
  function forgotSheet(k) {
    const d = today(), done = new Set(E.doneSessions(sessions()).map(s => s.date)), days = Array.from({ length: 14 }, (_, i) => E.addDays(d, -i)).filter(x => !done.has(x));
    return `<h2>Add a workout you forgot</h2><div class="opts">${plan().order.map(o => `<button data-act="forgot-key" data-key="${esc(o)}" aria-pressed="${o === k.key}">${esc(plan().workouts[o].name)}</button>`).join('')}</div><p class="soft">Which day? The sets are filled in from your plan, and you correct them on the next page.</p><div class="list">${days.map(x => U.pickDay(x, `data-act="forgot-day" data-day="${x}"`, (n => n ? n === 1 ? 'Yesterday' : `${n} days ago` : 'Today')(E.daysBetween(x, d)))).join('')}</div>`;
  }
  const forgotRow = () => U.go('Add a workout you forgot', 'data-act="forgot"', 'plus');
  const monthRow = () => U.go('Your month', 'data-act="month"', 'plan', 'Training days, totals and what got stronger');
  const laterNote = s => s.later ? '<p class="note">Added afterwards, with the numbers from your plan. Correct the sets that were different.</p>' : '';

  const acts = {
    later: d => sheet({ type: 'later', key: d.key }),
    'later-short': d => { ui.sheet = null; start(d.key, 'short'); },
    extra: () => start(E.EXTRA, 'short', { name: 'Extra workout', entries: E.extra(sessions(), today(), LIB, plan(), settings(), pain()).entries }),
    note: d => sheet({ type: 'note', ex: d.ex }),
    'note-save': d => { const text = document.getElementById('note').value.trim().slice(0, 140); ui.sheet = null; Store.put('meta/notes', { ...Store.get('meta/notes'), [d.ex]: { text, at: new Date().toISOString() } }); toast(text ? 'Note saved' : 'Note removed'); },
    'stuck-swap': d => { ui.sheet = { type: 'swap', e: null, ex: d.ex, key: d.key, stay: true }; Store.put('meta/seen', { ...seen(), hint: today() }); },
    'stuck-keep': d => { const s = seen(); Store.put('meta/seen', { ...s, hint: today(), stuck: { ...s.stuck, [d.ex]: today() } }); toast('It stays in your plan'); },
    month: d => { const m = d.m || E.month(today()); ui.view = 'month'; ui.month = m; ui.tab = 'history'; scrollTo(0, 0); render(); if (m < E.month(today()) && (seen().month || '') < m) Store.put('meta/seen', { ...seen(), month: m }); },
    forgot: () => sheet({ type: 'forgot', key: plan().order[0] }),
    'forgot-key': d => sheet({ ...ui.sheet, key: d.key }),
    'forgot-day': d => { const key = ui.sheet.key, id = d.day + '-' + Math.random().toString(36).slice(2, 9); ui.sheet = null; Store.put('sessions/' + id, E.forgotten(key, d.day, id, sessions(), plan(), settings(), pain())); open(id); },
  };
  return { saturday, forgotRow, monthRow, filled, countLine, spareLine, goalText, hello, monthTip, stillTip, later, noteLine, noteAdd, warmLine, logged, viewMonth, laterNote, acts, sheets: { later: laterSheet, note: noteSheet, forgot: forgotSheet } };
};
