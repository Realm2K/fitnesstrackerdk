const test = require('node:test'), A = require('node:assert/strict');
const E = require('../js/engine.js'), { DEFAULT_SETTINGS: S, DEFAULT_PLAN: P, LADDER, EXERCISES } = require('../js/data.js');
const { NEVER: D_NEVER } = require('../js/data.js');
let n = 0;
const ses = (date, entries, o = {}) => ({ id: 's' + ++n, type: 'lift', status: 'done', workout: 'A', mode: 'full', date, startedAt: date + 'T18:00:00.000Z', entries, ...o });
const en = (ex, kg, reps, o = {}) => ({ ex, sets: reps.map((r, i) => ({ kg: Array.isArray(kg) ? kg[i] : kg, reps: r })), rating: 'good', target: null, ...o });
const T = (kg, reps, min, kind = 'reps', extra = {}) => ({ target: { kind, sets: reps.map((r, i) => ({ kg: Array.isArray(kg) ? kg[i] : kg, reps: r, min })), ...extra } });
const G = 'goblet-squat', next = (h, d, sets = 3) => E.suggest(G, h, d, sets, S);
const kg = t => t.sets.map(s => s.kg), reps = t => t.sets.map(s => s.reps);

test('first time gives a guess at 8 reps', () => { const t = next([], '2027-01-04'); A.equal(t.kind, 'start'); A.deepEqual(reps(t), [8, 8, 8]); });
test('Good adds one rep, Easy adds two, never past the ceiling', () => {
  A.deepEqual(reps(next([ses('2027-01-04', [en(G, 14, [10, 10, 9])])], '2027-01-11')), [11, 11, 10]);
  A.deepEqual(reps(next([ses('2027-01-04', [en(G, 14, [10, 10, 14], { rating: 'easy' })])], '2027-01-11')), [12, 12, 15]);
});
test('ceilings: 20 at 8 kg, 15 at 10-14, 12 at 16+', () => { A.deepEqual([2, 8, 10, 14, 16, 32].map(k => E.ceil(k, S)), [20, 20, 15, 15, 12, 12]); });
test('16+ moves every set together', () => { const t = next([ses('2027-01-04', [en(G, 16, [12, 12, 12])])], '2027-01-11'); A.deepEqual(kg(t), [18, 18, 18]); A.ok(reps(t).every(r => r >= 6)); });
test('14 or less moves the first set, then one more each time', () => {
  let h = [ses('2027-01-04', [en(G, 14, [15, 15, 15])])], t = next(h, '2027-01-11'); A.deepEqual(kg(t), [16, 14, 14]);
  h.push(ses('2027-01-11', [en(G, [16, 14, 14], [9, 15, 15], { target: t })])); t = next(h, '2027-01-18'); A.deepEqual(kg(t), [16, 16, 14]);
  h.push(ses('2027-01-18', [en(G, [16, 16, 14], [9, 8, 15], { target: t })])); t = next(h, '2027-01-25'); A.deepEqual(kg(t), [16, 16, 16]);
});
test('one set short of the ceiling, or Too hard, does not move up', () => {
  A.deepEqual(kg(next([ses('2027-01-04', [en(G, 16, [12, 12, 11])])], '2027-01-11')), [16, 16, 16]);
  A.deepEqual(kg(next([ses('2027-01-04', [en(G, 16, [12, 12, 12], { rating: 'hard' })])], '2027-01-11')), [16, 16, 16]);
});
test('6 reps right after moving up is not a bad session', () => { A.equal(E.wasBad(en(G, 18, [6, 6, 6], T(18, [7, 7, 7], 6, 'up'))), false); });
test('one bad session repeats, two in a row step down', () => {
  const h = [ses('2027-01-04', [en(G, 16, [10, 10, 10])]), ses('2027-01-11', [en(G, 16, [9, 8, 8], T(16, [11, 11, 11], 10))])];
  let t = next(h, '2027-01-18'); A.equal(t.kind, 'repeat'); A.deepEqual(reps(t), [11, 11, 11]);
  h.push(ses('2027-01-18', [en(G, 16, [8, 7, 6], { target: t })])); t = next(h, '2027-01-25'); A.equal(t.kind, 'down'); A.deepEqual(kg(t), [14, 14, 14]);
});
test('two tough sessions with fine reps lower the reps, not the weight', () => {
  const h = [ses('2027-01-04', [en(G, 16, [11, 11, 11], { rating: 'hard', ...T(16, [11, 11, 11], 10) })]), ses('2027-01-11', [en(G, 16, [11, 11, 11], { rating: 'hard', ...T(16, [11, 11, 11], 10, 'repeat') })])];
  const t = next(h, '2027-01-18'); A.deepEqual(kg(t), [16, 16, 16]); A.deepEqual(reps(t), [9, 9, 9]);
});
test('a failed jump goes back with slower lowering', () => {
  const h = [ses('2027-01-04', [en(G, 16, [12, 12, 12])]), ses('2027-01-11', [en(G, 18, [5, 4, 4], T(18, [7, 7, 7], 6, 'up'))])];
  let t = next(h, '2027-01-18'); A.equal(t.kind, 'repeat');
  h.push(ses('2027-01-18', [en(G, 18, [5, 5, 4], { target: t })])); t = next(h, '2027-01-25'); A.deepEqual(kg(t), [16, 16, 16]); A.match(t.tip, /3 seconds/);
});
test('outgrown 32 kg gets a harder version, never 34', () => { const t = next([ses('2027-01-04', [en(G, 32, [12, 12, 12])])], '2027-01-11'); A.deepEqual(kg(t), [32, 32, 32]); A.equal(t.kind, 'harder'); A.ok(t.tip); });
test('choosing your own weight is respected and never counted as bad', () => { const t = next([ses('2027-01-04', [en(G, 12, [10, 10, 10], T(16, [10, 10, 10], 10))])], '2027-01-11'); A.deepEqual(kg(t), [12, 12, 12]); A.deepEqual(reps(t), [11, 11, 11]); });
test('comeback: 13 days no, 14 days 10% and one set less, 28 days 20%', () => {
  const h = [ses('2027-01-04', [en(G, 20, [10, 10, 10])])];
  A.equal(next(h, '2027-01-17').kind, 'reps');
  let t = next(h, '2027-01-18'); A.equal(t.kind, 'comeback'); A.deepEqual(kg(t), [18, 18]);
  t = next(h, '2027-02-01'); A.deepEqual(kg(t), [16, 16]);
});
test('comeback rounds down to a weight that exists', () => { A.deepEqual(kg(next([ses('2027-01-04', [en(G, 16, [10, 10, 10])])], '2027-01-18')), [14, 14]); A.deepEqual(kg(next([ses('2027-01-04', [en(G, 2, [10, 10, 10])])], '2027-03-18')), [2, 2]); });
test('Workout B is also lighter when A was the first one back, but a skipped exercise alone is no comeback', () => {
  const h = [ses('2027-01-04', [en('db-curl', 10, [10, 10, 10])]), ses('2027-01-25', [en(G, 14, [10, 10, 10])])];
  A.equal(E.suggest('db-curl', h, '2027-01-28', 3, S).kind, 'comeback');
  const k = [ses('2027-01-04', [en('db-curl', 10, [10, 10, 10])]), ses('2027-01-11', [en(G, 14, [9, 9, 9])]), ses('2027-01-18', [en(G, 14, [9, 9, 9])])];
  A.equal(E.suggest('db-curl', k, '2027-01-21', 3, S).kind, 'reps');
});
test('after a comeback the weight climbs back quickly', () => {
  const h = [ses('2027-01-04', [en(G, 20, [10, 10, 10])])]; let t = next(h, '2027-02-04'); A.deepEqual(kg(t), [16, 16]);
  h.push(ses('2027-02-04', [en(G, 16, [10, 10], { target: t })])); t = next(h, '2027-02-11'); A.deepEqual(kg(t), [18, 18, 18]);
  h.push(ses('2027-02-11', [en(G, 18, [8, 8, 8], { target: t })])); t = next(h, '2027-02-18'); A.deepEqual(kg(t), [20, 20, 20]); A.ok(!t.pre);
});
test('200 random training histories only ever suggest real weights and sane reps', () => {
  let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 200; k++) { const h = []; let d = '2027-01-04';
    for (let i = 0; i < 40; i++) { const ex = Object.keys(EXERCISES)[k % 11], t = E.suggest(ex, h, d, rnd() < .3 ? 2 : 3, S);
      for (const s of t.sets) { A.ok(LADDER.includes(s.kg), 'weight ' + s.kg); A.ok(Number.isInteger(s.reps) && s.reps >= 5 && s.reps <= 30, 'reps ' + s.reps + ' ' + t.kind); } A.ok(t.reason && t.reason.length < 130);
      h.push(ses(d, [{ ex, target: t, rating: [null, 'easy', 'good', 'good', 'hard'][Math.floor(rnd() * 5)], sets: t.sets.map(s => ({ kg: s.kg, reps: Math.max(1, s.reps + Math.floor(rnd() * 5) - 2) })) }])); d = E.addDays(d, rnd() < .1 ? 20 : 7); } }
});
test('steady progress over 24 weeks: bench climbs, lateral raise does not run away', () => {
  for (const [ex, lo, hi] of [['db-bench-press', 14, 24], ['lateral-raise', 4, 10]]) { const h = []; let d = '2027-01-04', max = EXERCISES[ex].start * 1.4;
    for (let i = 0; i < 24; i++) { const t = E.suggest(ex, h, d, 3, S), can = kg => Math.max(1, Math.floor(30 * (max / kg - 1)));
      const sets = t.sets.map((s, j) => ({ kg: s.kg, reps: Math.min(s.reps, Math.max(1, can(s.kg) - j)) })); h.push(ses(d, [{ ex, target: t, rating: 'good', sets }])); d = E.addDays(d, 7); max *= 1.02; }
    const top = Math.max(...h.at(-1).entries[0].sets.map(s => s.kg)); A.ok(top >= lo && top <= hi, ex + ' ended at ' + top); }
});

// schedule: 2026-12-22 is a Tuesday
const three = [en(G, 14, [8, 8, 8])], w = (d, k) => ses(d, three, { workout: k });
test('never plans Tuesday or Friday, and never two days in a row', () => {
  for (let a = 0; a < 21; a++) for (let b = 0; b <= a; b++) { const t = E.addDays('2026-12-21', a), h = [w(E.addDays('2026-12-21', b), 'A')], x = E.next(h, t, P, S);
    A.ok(![1, 4].includes(E.dow(x.date)), t + ' > ' + x.date); A.ok(x.date >= t); A.ok(E.daysBetween(h[0].date, x.date) >= 2, h[0].date + ' ' + x.date); }
});
test('backup days', () => {
  A.deepEqual([E.next([], '2026-12-22', P, S).date, E.next([], '2026-12-22', P, S).workout], ['2026-12-23', 'A']);
  A.equal(E.next([w('2026-12-21', 'A')], '2026-12-22', P, S).date, '2026-12-24');
  A.equal(E.next([w('2026-12-21', 'A')], '2026-12-25', P, S).date, '2026-12-26');
  A.equal(E.next([w('2026-12-21', 'A'), w('2026-12-24', 'B')], '2026-12-25', P, S).date, '2026-12-28');
  A.equal(E.next([w('2026-12-23', 'A')], '2026-12-24', P, S).date, '2026-12-26');
});
test('streak: this week never breaks it, short counts, a quiet week keeps the best', () => {
  const h = [w('2027-01-04', 'A'), w('2027-01-07', 'B'), w('2027-01-11', 'A'), ses('2027-01-14', three, { mode: 'short', workout: 'B' })];
  const plain = { ...S, spareEvery: 0 };
  A.deepEqual(E.streak(h, '2027-01-18', plain), { now: 2, best: 2, thisWeek: 0, spare: 0, saved: [] });
  A.deepEqual(E.streak(h, '2027-01-26', plain), { now: 0, best: 2, thisWeek: 0, spare: 0, saved: [] });
});
test('weeks 3 and 4 have fewer sets at the end and week 5 is normal again', () => {
  const h = []; for (let i = 0; i < 5; i++) h.push(w(E.addDays('2027-01-04', 7 * i), 'A'), w(E.addDays('2027-01-07', 7 * i), 'B'));
  const sets = d => E.build('A', 'full', h.filter(s => s.date < d), d, P, S).map(e => e.target.sets.length);
  A.deepEqual(sets('2027-01-11'), [3, 3, 3, 3, 3]); A.deepEqual(sets('2027-01-18'), [3, 3, 3, 2, 2]); A.deepEqual(sets('2027-02-01'), [3, 3, 3, 3, 3]);
});
test('time: full fits 45 minutes, short about 15', () => {
  for (const k of ['A', 'B']) { A.ok(E.minutes(E.build(k, 'full', [], '2027-01-04', P, S), 'full', S) <= 45); const m = E.minutes(E.build(k, 'short', [], '2027-01-04', P, S), 'short', S); A.ok(m <= 16, 'short ' + m); }
});
test('curl and triceps alternate', () => { const e = E.build('B', 'full', [], '2027-01-04', P, S); A.deepEqual(E.steps(e).slice(-6).map(s => s.e), [4, 5, 4, 5, 4, 5]); });
test('records: weight and rep records, none the first time', () => {
  const a = ses('2027-01-04', [en(G, 14, [10, 10, 9])]), b = ses('2027-01-11', [en(G, 14, [11, 10, 10])]), c = ses('2027-01-18', [en(G, 16, [8, 8, 8])]);
  A.deepEqual(E.records(a, [a]), []); A.equal(E.records(b, [a, b])[0].kind, 'reps'); A.equal(E.records(c, [a, b, c])[0].kind, 'weight');
});
test('dates survive the clock change and new year', () => { A.equal(E.daysBetween('2027-03-22', '2027-03-29'), 7); A.equal(E.weekStart('2027-01-01'), '2026-12-28'); });
// ---- swapping and pain ----
const { LIB, GROUPS } = require('../js/library.js');
test('library is complete', () => { A.deepEqual(Object.keys(LIB).sort(), Object.keys(EXERCISES).sort()); for (const [k, l] of Object.entries(LIB)) { A.ok(GROUPS[l.group], k); A.ok(l.cues.length >= 3 && l.cues.length <= 4 && l.mistakes.length >= 2 && l.setup && l.easier && l.harder && l.main.length && l.why, k); A.ok(LADDER.includes(EXERCISES[k].start), k); } });
test('every exercise in the plan has 3 swaps that are not already in the workout', () => { for (const w of Object.values(P.workouts)) { const use = w.items.map(i => i.ex); for (const x of use) { const a = E.alternatives(x, use, LIB); A.equal(a.length, 3, x + ': ' + a); A.ok(a.every(y => !use.includes(y))); } } });
test('swapping mid-exercise keeps logged sets and moves the rest', () => {
  const e = E.build('A', 'full', [], '2027-01-04', P, S); e[0].sets.push({ kg: 14, reps: 8 }); const r = E.swapEntry(e, 0, 'split-squat', [], '2027-01-04', S);
  A.equal(r.length, 6); A.equal(r[0].sets.length, 1); A.equal(E.planned(r[0]), 1); A.equal(r[1].ex, 'split-squat'); A.equal(r[1].target.sets.length, 2); A.equal(E.current(r, null).e, 1);
  const b = E.build('B', 'full', [], '2027-01-04', P, S), q = E.swapEntry(b, 4, 'hammer-curl', [], '2027-01-04', S); A.deepEqual(E.steps(q).slice(-6).map(s => s.e), [4, 5, 4, 5, 4, 5]);
});
test('a permanent swap changes the plan and nothing else', () => { const p = E.swapPlan(P, 'A', 'goblet-squat', 'db-squat'); A.equal(p.workouts.A.items[0].ex, 'db-squat'); A.equal(P.workouts.A.items[0].ex, 'goblet-squat'); A.deepEqual(p.workouts.B, P.workouts.B); });
test('pain stops every increase, but a comeback still gets lighter', () => {
  for (const h of [[ses('2027-01-04', [en(G, 16, [12, 12, 12])])], [ses('2027-01-04', [en(G, 14, [9, 9, 9], { rating: 'easy' })])]]) { const t = E.suggest(G, h, '2027-01-11', 3, S, true); A.equal(t.kind, 'hold'); A.deepEqual(kg(t), h[0].entries[0].sets.map(s => s.kg)); A.deepEqual(reps(t), h[0].entries[0].sets.map(s => s.reps)); }
  A.equal(E.suggest(G, [ses('2027-01-04', [en(G, 20, [10, 10, 10])])], '2027-02-04', 3, S, true).kind, 'comeback');
  A.equal(E.wasBad(en(G, 14, [3, 3, 3], { pain: true, rating: 'hard' })), false);
});
// ---- stage 4 ----
const { NEEDS_BENCH } = require('../js/library.js'), GEN = (o = {}) => E.generate({ goal: 'muscle', days: [0, 3], time: 45, bench: true, focus: [], ...o }, LIB, NEEDS_BENCH, S);
test('30 minutes keeps the first three exercises and fits', () => { for (const k of ['A', 'B']) { const e = E.build(k, 'mid', [], '2027-01-04', P, S); A.ok(E.minutes(e, 'mid', S) <= 30); const ids = e.map(x => x.ex); for (const i of P.workouts[k].items.slice(0, 3)) A.ok(ids.includes(i.ex)); } });
test('a plan that is too long is trimmed to 45 minutes', () => { const p = E.swapPlan(P, 'A', 'x', 'y'); p.workouts.A.items.forEach(i => i.sets = 5); A.ok(E.minutes(E.build('A', 'full', [], '2027-01-04', p, S), 'full', S) <= 45); });
test('fewer weight changes: never more than your order, first two stay, no set is lost', () => {
  const h = [ses('2027-01-04', [en('goblet-squat', 20, [8, 8, 8]), en('db-bench-press', 14, [8, 8, 8]), en('one-arm-row', 20, [8, 8, 8]), en('romanian-deadlift', 14, [8, 8, 8])])];
  const mine = E.build('A', 'full', h, '2027-01-11', P, { ...S, fewChanges: 0 }), less = E.build('A', 'full', h, '2027-01-11', P, S);
  A.ok(E.changes(less) < E.changes(mine)); A.deepEqual(less.slice(0, 2).map(e => e.ex), mine.slice(0, 2).map(e => e.ex)); A.deepEqual(less.map(e => e.ex).sort(), mine.map(e => e.ex).sort());
});
test('a pair with different weights is done one after the other', () => { const h = [ses('2027-01-04', [en('db-curl', 8, [9, 9, 9]), en('overhead-triceps', 12, [9, 9, 9])], { workout: 'B' })], e = E.build('B', 'full', h, '2027-01-11', P, S); A.ok(!e.some(x => x.pair)); A.ok(e.some(x => x.split)); A.equal(E.build('B', 'full', [], '2027-01-11', P, S).filter(x => x.pair).length, 2); });
test('moving a session: holds, ends when done or when the day has passed', () => {
  const h = [w('2027-01-04', 'A')], mv = { B: { to: '2027-01-09', at: '2027-01-05T08:00:00Z' } };
  A.equal(E.next(h, '2027-01-05', P, S, mv).date, '2027-01-09'); A.equal(E.next(h, '2027-01-10', P, S, mv).date, '2027-01-10');
  A.equal(E.next([...h, w('2027-01-09', 'B')], '2027-01-10', P, S, mv).workout, 'A');
});
test('coming sessions alternate, avoid Tuesday and Friday and back-to-back days', () => { for (let i = 0; i < 14; i++) for (const p of [P, GEN({ days: [0, 3, 5] }), GEN({ days: [2, 6] })]) { const u = E.upcoming([w('2027-01-04', 'A')], E.addDays('2027-01-04', i), p, S, {}, 6); u.forEach((x, j) => { A.ok(![1, 4].includes(E.dow(x.date))); if (j) A.ok(E.daysBetween(u[j - 1].date, x.date) >= 2, u[j - 1].date + ' ' + x.date); }); } });
test('move choices never include Tuesday, Friday or a day you already trained', () => { for (const x of E.moveDays([w('2027-01-04', 'A')], '2027-01-04', P, S, {}, 'B')) { A.ok(![1, 4].includes(E.dow(x.date))); A.notEqual(x.date, '2027-01-04'); } });
test('generator: the usual answers give the starting plan', () => { const g = GEN(); for (const k of ['A', 'B']) { A.deepEqual(g.workouts[k].items, P.workouts[k].items); A.equal(g.workouts[k].day, P.workouts[k].day); } });
test('generator: every combination is valid, fits the time, respects equipment and focus', () => {
  const foc = [[], ...Object.keys(GROUPS).map(g => [g]), ['chest', 'back'], ['biceps', 'triceps']];
  for (const goal of ['muscle', 'strength', 'habit']) for (const days of [[0, 3], [2, 5], [0, 3, 5]]) for (const time of [15, 30, 45]) for (const bench of [true, false]) for (const focus of foc) {
    const g = GEN({ goal, days, time, bench, focus }), n = JSON.stringify({ goal, days, time, bench, focus }); A.ok(E.validPlan(g), n); A.equal(g.order.length, days.length);
    for (const wo of Object.values(g.workouts)) { const ids = wo.items.map(i => i.ex); A.equal(new Set(ids).size, ids.length, n); if (!bench) A.ok(!ids.some(i => NEEDS_BENCH.includes(i)), n);
      if (focus.length) A.equal(LIB[ids[0]].group === focus[0] || focus.includes(LIB[ids[0]].group), true, n + ids);
      const mode = time === 15 ? 'short' : time === 30 ? 'mid' : 'full', m = E.minutes(wo.items.map(x => ({ ...x, target: { sets: Array(x.sets).fill({ kg: 10, reps: 8 }) }, sets: [] })), mode, S); A.ok(m <= time, n + ' ' + m); } }
});
test('week summary counts sessions and finds what improved', () => {
  const h = [ses('2027-01-04', [en(G, 14, [8, 8, 8])], { endedAt: '2027-01-04T18:40:00Z' }), ses('2027-01-11', [en(G, 14, [10, 9, 9])], { endedAt: '2027-01-11T18:35:00Z' }), ses('2027-01-14', [en('db-curl', 8, [8, 8])], { mode: 'short' })];
  const x = E.week(h, '2027-01-11', S); A.deepEqual([x.sessions, x.sets, x.minutes, x.better.length], [1, 3, 35, 1]); A.equal(x.better[0].to.reps, 10);
  A.deepEqual(E.series(G, h).map(p => p.score), [17.7, 18.7]);
});
test('an alternating pair moves as one block', () => {
  const l = 'abcd'.split('').map(ex => ({ ex, sets: 3, ...('cd'.includes(ex) ? { pair: 'p' } : {}) })), o = a => a.map(x => x.ex).join('');
  A.equal(o(E.moveItem(l, 3, -1)), 'acdb'); A.equal(o(E.moveItem(l, 1, 1)), 'acdb'); A.equal(E.moveItem(l, 2, 1), l); A.equal(E.moveItem(l, 0, -1), l);
});
test('move choices play the move out: B shifts along, and the order holds', () => {
  const h = [ses('2026-12-17', [en(G, 14, [10, 10, 10])], { workout: 'B' })], m = E.moveDays(h, '2026-12-21', P, S, {}, 'A');
  A.ok(m.every(x => !D_NEVER.includes(E.dow(x.date)))); A.equal(m.find(x => x.date === '2026-12-23').close, false); A.ok(m.some(x => x.date === '2026-12-24'));
  const b = E.moveDays(h, '2026-12-21', P, S, {}, 'B').map(x => x.date); A.ok(!b.includes('2026-12-21')); A.equal(E.moveDays(h, '2026-12-21', P, S, {}, 'B').find(x => x.date === '2026-12-23')?.close, false);
});
test('a new plan starts with its first workout', () => {
  const h = [ses('2026-12-14', [en(G, 14, [10, 10, 10])])]; A.equal(E.next(h, '2026-12-17', P, S).workout, 'B'); A.equal(E.next(h, '2026-12-17', { ...P, newAt: '2026-12-15T10:00:00.000Z' }, S).workout, 'A');
});

// ---- stage 5 ----
const { LIB: L5 } = require('../js/library.js'), PU = 'push-up', body = (reps, o = {}) => en(PU, 0, reps, o), pu = (h, d) => E.suggest(PU, h, d, 3, S);
test('no weight: starts at a rep goal, adds reps, and never suggests kilos', () => {
  let t = pu([], '2027-01-04'); A.deepEqual([kg(t), reps(t)], [[0, 0, 0], [8, 8, 8]]);
  t = pu([ses('2027-01-04', [body([8, 8, 7])])], '2027-01-11'); A.deepEqual([kg(t), reps(t)], [[0, 0, 0], [9, 9, 8]]);
  t = pu([ses('2027-01-04', [body([20, 20, 21])])], '2027-01-11'); A.equal(t.kind, 'harder'); A.deepEqual(reps(t), [10, 10, 10]); A.ok(t.tip); A.deepEqual(kg(t), [0, 0, 0]);
});
test('no weight: tough once repeats, tough twice drops 2 reps, a break means fewer reps', () => {
  const T0 = r => ({ target: { kind: 'reps', sets: r.map(x => ({ kg: 0, reps: x, min: x - 1 })) } });
  const h = [ses('2027-01-04', [body([10, 10, 10])]), ses('2027-01-11', [body([10, 9, 8], { ...T0([11, 11, 11]), rating: 'hard' })])]; let t = pu(h, '2027-01-18'); A.equal(t.kind, 'repeat'); A.deepEqual(reps(t), [11, 11, 11]);
  h.push(ses('2027-01-18', [body([9, 8, 8], { target: t, rating: 'hard' })])); t = pu(h, '2027-01-25'); A.equal(t.kind, 'down'); A.deepEqual(reps(t), [7, 6, 6]);
  t = pu([ses('2027-01-04', [body([10, 10, 10])])], '2027-02-10'); A.equal(t.kind, 'comeback'); A.deepEqual(reps(t), [8, 8]);
});
test('no weight never counts as a weight change, and records are about reps', () => {
  A.equal(E.changes([{ ex: G, target: { sets: [{ kg: 14 }] }, sets: [] }, { ex: PU, target: { sets: [{ kg: 0 }] }, sets: [] }, { ex: G, target: { sets: [{ kg: 14 }] }, sets: [] }]), 0);
  const a = ses('2027-01-04', [body([8, 8, 8])]), b = ses('2027-01-11', [body([10, 8, 8])]); A.deepEqual(E.records(b, [a, b]), [{ ex: PU, kind: 'reps', kg: 0, reps: 10 }]); A.deepEqual(E.series(PU, [a, b]).map(x => x.score), [8, 10]);
});
const EX5 = ['goblet-squat', 'db-bench-press', 'one-arm-row', 'romanian-deadlift'], drops = n => [['2027-01-04', 10], ['2027-01-11', 8], ['2027-01-18', 6]].map(([d, r], i) => ses(d, EX5.map((x, j) => en(x, 14, j < n ? [r, r, r] : [10 + i, 10 + i, 10 + i], T(14, j < n ? [10, 10, 10] : [10 + i, 10 + i, 10 + i], j < n ? 9 : 5)))));
test('easier week: suggested when 3 exercises drop twice in a row, not for 2, not after "not now"', () => {
  A.equal(E.easierWeek(drops(3), '2027-01-25', S).kind, 'drop'); A.equal(E.easierWeek(drops(2), '2027-01-25', S), null); A.equal(E.easierWeek(drops(3).slice(0, 2), '2027-01-18', S), null);
  A.equal(E.easierWeek(drops(3), '2027-01-25', S, '2027-01-20'), null); A.equal(E.easierWeek(drops(3), '2027-02-20', S), null, 'after a break the comeback rule is in charge');
  A.equal(E.easierWeek(drops(3), '2027-01-25', { ...S, easyFrom: '2027-01-25' }), null); A.equal(E.easierWeek([], '2027-01-25', S), null);
});
test('easier week: suggested after 8 steady weeks, and the count starts again afterwards', () => {
  const h = []; for (let i = 0; i < 8; i++) for (const d of [0, 3]) h.push(ses(E.addDays('2027-01-04', i * 7 + d), [en(G, 14, [8 + i % 3, 9, 9])]));
  A.equal(E.easierWeek(h, '2027-03-01', S).kind, 'weeks'); A.equal(E.easierWeek(h.slice(0, 14), '2027-02-22', S), null); A.equal(E.easierWeek(h, '2027-03-01', { ...S, easyFrom: '2027-01-25' }), null);
});
test('during an easier week: same weight, 2 sets, 3 fewer reps, and afterwards you carry on where you were', () => {
  const h = [ses('2027-01-04', [en(G, 14, [11, 11, 10])])], s = { ...S, easyFrom: '2027-01-11' }, t = E.suggest(G, h, '2027-01-11', 3, s);
  A.equal(t.kind, 'easy'); A.deepEqual([kg(t), reps(t)], [[14, 14], [8, 8]]);
  h.push(ses('2027-01-11', [en(G, 14, [8, 8], { target: t, rating: 'easy' }), en(PU, 0, [8, 8])])); const u = E.suggest(G, h, '2027-01-18', 3, s); A.deepEqual([kg(u), reps(u)], [[14, 14, 14], [12, 12, 11]]); A.equal(E.series(G, h).length, 1); A.equal(E.streak(h, '2027-01-11', S).thisWeek, 1);
});
const run = (date, km, min) => ({ id: 'r' + ++n, type: 'run', status: 'done', date, startedAt: date + 'T09:00:00.000Z', km, min, entries: [] });
test('runs show in the week but never touch the plan, the streak or the 16', () => {
  const h = [ses('2027-01-04', [en(G, 14, [10, 10, 10])])], r = [...h, run('2027-01-09', 5, 28.5)];
  A.equal(E.counted(r, S).length, 1); A.deepEqual(E.streak(r, '2027-01-10', S), E.streak(h, '2027-01-10', S)); A.deepEqual(E.next(r, '2027-01-10', P, S), E.next(h, '2027-01-10', P, S)); A.deepEqual([E.week(r, '2027-01-04', S).runs, E.week(r, '2027-01-04', S).km], [1, 5]); A.equal(E.pace(r[1]), '5:42'); A.equal(E.runs([{ ...r[1], deletedAt: 'x' }]).length, 0);
});
test('muscles: main sets count 1, helpers a half, and only this week', () => {
  const h = [ses('2027-01-04', [en(G, 14, [10, 10, 10])]), ses('2027-01-11', [en(G, 14, [10, 10, 10]), en('db-bench-press', 12, [8, 8])])], m = Object.fromEntries(E.muscles(h, '2027-01-12', L5, S).list.map(x => [x.id, x]));
  A.equal(m.quads.sets, 3); A.equal(m.glutes.sets, 3); A.equal(m.core.sets, 1.5); A.equal(m.chest.sets, 2); A.equal(m.triceps.sets, 1); A.equal(m.calves.last, null); A.equal(m.quads.ready, false); A.deepEqual(E.muscles(h, '2027-01-12', L5, S).low, [], 'too early to judge');
  A.equal(E.muscles(h, '2027-01-18', L5, S).past, true); A.equal(E.muscles(h, '2027-01-18', L5, S).list.find(x => x.id === 'quads').sets, 3, 'Monday before training still shows last week');
  A.equal(E.muscles(h, '2027-01-13', L5, S).list.find(x => x.id === 'quads').ready, true);
});
test('muscles: your starting plan leaves out calves and rear shoulders, and that is pointed out with a fitting exercise', () => {
  const h = ['2027-01-04', '2027-01-07', '2027-01-11', '2027-01-14'].map((d, i) => ses(d, P.workouts['AB'[i % 2]].items.map(x => en(x.ex, 8, [10, 10, 10])))), low = E.muscles(h, '2027-01-15', L5, S).low;
  A.deepEqual(low.map(x => [x.id, x.ex]), [['rear', 'rear-raise'], ['calves', 'calf-raise']]);
});
test('every muscle in the library has a place on the map, and everything in the library can be done', () => {
  for (const k in EXERCISES) { A.ok(L5[k], k); const all = E.muscles([ses('2027-01-04', [en(k, 8, [8])])], '2027-01-04', L5, S).list; A.ok(all.every(x => x && !isNaN(x.sets)) && all.some(x => x.sets === 1), k); }
});

// ---- reminders in the iPhone app ----
const rem = (all, d, moves = {}, plan = P) => E.reminders(all, d, plan, S, moves);
test('reminders: Monday and Thursday for four weeks if nothing is done', () => {
  const l = rem([], '2027-01-04'); A.equal(l.length, 8); A.deepEqual([...new Set(l.map(x => E.dow(x.date)))], [0, 3]); A.equal(l[0].date, '2027-01-04'); A.ok(l.every(x => x.workout === 'A'));
});
test('reminders: never Tuesday or Friday, never twice in two days', () => {
  for (let i = 0; i < 28; i++) for (const h of [[], [w('2027-01-04', 'A')], [w('2027-01-06', 'A')], [w('2027-01-04', 'A'), w('2027-01-07', 'B')]]) {
    const l = rem(h, E.addDays('2027-01-04', i)); A.ok(l.length); for (const [k, x] of l.entries()) { A.ok(!D_NEVER.includes(E.dow(x.date))); if (k > 1) A.ok(E.daysBetween(l[k - 1].date, x.date) >= 2); }
  }
});
test('reminders: the day the app shows as next comes first, then only planned days', () => { A.deepEqual(rem([], '2027-01-05').slice(0, 3).map(x => x.date), ['2027-01-06', '2027-01-07', '2027-01-11']); A.deepEqual(rem([], '2027-01-04').slice(0, 2).map(x => x.date), ['2027-01-04', '2027-01-07']); });
test('reminders: none on a day that is done, and B is next', () => { const l = rem([w('2027-01-04', 'A')], '2027-01-04'); A.equal(l[0].date, '2027-01-07'); A.equal(l[0].workout, 'B'); });
test('reminders: Saturday only when it makes the week full', () => {
  A.ok(rem([w('2027-01-07', 'A')], '2027-01-08')[0].backup); A.equal(rem([w('2027-01-07', 'A')], '2027-01-08')[0].date, '2027-01-09');
  A.equal(rem([w('2027-01-04', 'A'), w('2027-01-07', 'B')], '2027-01-08')[0].date, '2027-01-11'); A.deepEqual(rem([], '2027-01-08').slice(0, 2).map(x => x.date), ['2027-01-09', '2027-01-11']);
});
test('reminders: a session you moved is reminded on its new day', () => { const l = rem([], '2027-01-04', { A: { to: '2027-01-06', at: '2027-01-04T08:00:00.000Z' } }); A.equal(l[0].date, '2027-01-06'); });
test('reminders: follow other days in the plan', () => { const p = structuredClone(P); p.workouts.A.day = 2; p.workouts.B.day = 5; A.deepEqual([...new Set(rem([], '2027-01-04', {}, p).map(x => E.dow(x.date)))], [2, 5]); });

// ---- extra features ----
const LIBX = require('../js/library.js').LIB;
const fullWeeks = (from, n) => Array.from({ length: n }, (_, i) => [w(E.addDays(from, 7 * i), 'A'), w(E.addDays(from, 7 * i + 3), 'B')]).flat();
test('week off: two full weeks earn one, it covers a quiet week, and the streak goes on without counting it', () => {
  const h = fullWeeks('2027-01-04', 2);
  A.equal(E.streak(h, '2027-01-14', S).spare, 1);
  let s = E.streak(h, '2027-01-25', S); A.deepEqual([s.now, s.spare, s.saved], [2, 0, ['2027-01-18']]);
  h.push(...fullWeeks('2027-01-25', 1)); s = E.streak(h, '2027-01-30', S); A.deepEqual([s.now, s.best], [3, 3]);
  s = E.streak(h.slice(0, 4), '2027-02-01', S); A.deepEqual([s.now, s.spare, s.saved], [0, 0, ['2027-01-18']]); // a second quiet week with nothing saved
});
test('week off: never more than two saved, none before two full weeks, one session is still short of a week', () => {
  A.equal(E.streak(fullWeeks('2027-01-04', 10), '2027-03-13', S).spare, 2);
  A.equal(E.streak(fullWeeks('2027-01-04', 1), '2027-01-18', S).now, 0);
  const s = E.streak([...fullWeeks('2027-01-04', 2), w('2027-01-18', 'A')], '2027-01-25', S); A.deepEqual([s.now, s.saved], [2, ['2027-01-18']]);
  A.deepEqual(E.streak([], '2027-01-04', S), { now: 0, best: 0, thisWeek: 0, spare: 0, saved: [] });
});
test('after 16 sessions a new round starts and the total is kept', () => {
  const r = n => { const x = E.round(n, S); return [x.n, x.done, x.full]; };
  A.deepEqual([0, 1, 16, 17, 32, 33].map(r), [[1, 0, false], [1, 1, false], [1, 16, true], [2, 1, false], [2, 16, true], [3, 1, false]]); A.equal(E.round(40, S).total, 40);
});
test('a record is noticed as the set is logged, once, and never the first time', () => {
  const old = [ses('2027-01-04', [en(G, 14, [10, 10, 9])])], now = (kg, reps) => ({ ...ses('2027-01-11', [en(G, kg, reps)]), status: 'active' });
  A.equal(E.newRecord(now(14, [10]), 0, old), null); A.equal(E.newRecord(now(14, [11]), 0, old).reps, 11); A.equal(E.newRecord(now(14, [11, 11]), 0, old), null); A.equal(E.newRecord(now(14, [11, 12]), 0, old).reps, 12);
  A.equal(E.newRecord(now(16, [7]), 0, old).kind, 'weight'); A.equal(E.newRecord(now(16, [7, 8]), 0, old), null); A.equal(E.newRecord(now(14, [30]), 0, []), null);
});
test('warm-up sets: only for heavy, cold muscles, with the weight already on the dumbbells when it fits', () => {
  const e = (ex, kg, done = 0, at = '') => ({ ex, target: { sets: [{ kg, reps: 8 }] }, sets: Array(done).fill({ kg, reps: 8, at }) }), f = (l, i, mode = 'full', s = S) => E.warmup(l, i, LIBX, s, mode);
  A.equal(f([e(G, 24)], 0), null); // the warm-up page has the first one
  A.deepEqual(f([e(G, 24, 3), e('db-bench-press', 20)], 1), { kg: 12, reps: 6, ready: false }); // one dumbbell in use, so the pair must be set
  A.deepEqual(f([e('db-squat', 14, 3), e('db-bench-press', 24)], 1), { kg: 14, reps: 6, ready: true });
  A.equal(f([e(G, 24, 3), e('db-bench-press', 14)], 1), null); A.equal(f([e(G, 24, 3), e('romanian-deadlift', 24)], 1), null); A.equal(f([e(G, 24, 3), e('lateral-raise', 16)], 1), null);
  A.equal(f([e('db-bench-press', 20, 3), e('incline-press', 18)], 1), null); A.equal(f([e(G, 24, 3), e('db-bench-press', 20, 1)], 1), null); A.equal(f([e(G, 24, 3), e('db-bench-press', 20)], 1, 'short'), null);
  for (const kg of LADDER) { const x = f([e(G, 32, 3), e('db-bench-press', kg)], 1); A.ok(!x || (LADDER.includes(x.kg) && x.kg < kg)); }
});
test('month: days, full weeks, totals and what got stronger', () => {
  const h = [ses('2026-12-28', [en(G, 14, [8, 8, 8])]), ses('2027-01-04', [en(G, 14, [10, 10, 10]), en('db-bench-press', 10, [10])]), ses('2027-01-07', three, { workout: 'B' }), { id: 'r', type: 'run', status: 'done', date: '2027-01-09', startedAt: '2027-01-09T10:00:00Z', km: 5, min: 30, entries: [] }, ses('2027-01-31', three), ses('2027-02-01', three)];
  const m = E.monthReport(h, '2027-01', S); A.equal(m.sessions, 3); A.equal(m.runs, 1); A.equal(m.weeks.length, 5); A.deepEqual(m.weeks.map(x => x.full), [false, true, false, false, false]);
  A.equal(m.weeks[0].days.filter(Boolean).length, 3); A.equal(m.weeks.flatMap(x => x.days).filter(Boolean).length, 31); A.equal(m.weeks[1].days[0].lift, 'A'); A.ok(m.weeks[1].days[5].run); A.ok(m.better.some(b => b.ex === G && b.from.reps === 8));
  A.equal(E.monthReport([ses('2027-01-04', [en('db-bench-press', 10, [10]), en('one-arm-row', 10, [10])])], '2027-01', S).kg, 400); // two dumbbells, two sides
  A.equal(E.monthReport(h, '2026-11', S).sets, 0); A.deepEqual([E.addMonths('2026-12', 1), E.addMonths('2027-01', -1), E.addMonths('2027-01', -13)], ['2027-01', '2026-12', '2025-12']);
});
test('stronger since the start: needs three sessions, ignores bodyweight and one careful first guess', () => {
  const h = [ses('2027-01-04', [en(G, 10, [8]), en('push-up', 0, [5])]), ses('2027-01-11', [en(G, 14, [8]), en('push-up', 0, [9])])]; A.equal(E.strength(h).n, 0);
  h.push(ses('2027-01-18', [en(G, 16, [8]), en('push-up', 0, [15])])); const s = E.strength(h); A.equal(s.n, 1); A.equal(s.pct, 15);
});
test('standing still: found after 4 sessions without progress, quiet after Keep it, pain, a break or a harder version', () => {
  const at = (n, reps, o) => Array.from({ length: n }, (_, i) => ses(E.addDays('2027-01-04', 7 * i), [en(G, 14, reps(i), o)])), flat = at(5, () => [10, 10, 10]), d = '2027-02-04', f = (h, seen, pain, day = d) => E.stuck(h, day, S, seen, pain);
  A.deepEqual(f(flat), [G]); A.deepEqual(f(flat.slice(0, 4)), []); A.deepEqual(f(at(5, i => [10 + (i === 4), 10, 10])), []);
  A.deepEqual(f(flat, { [G]: '2027-02-01' }), []); A.deepEqual(f(flat, { [G]: '2027-01-01' }), [G]); A.deepEqual(f(flat, {}, { [G]: { on: true } }), []); A.deepEqual(f(flat, {}, {}, '2027-02-20'), []);
  A.deepEqual(f(at(5, () => [10, 10, 10], T(14, [10], 8, 'harder', { tip: 'x' }))), []);
  A.deepEqual(f([flat[0], ...flat.slice(1).map(s => ({ ...s, date: E.addDays(s.date, 21) }))], {}, {}, '2027-02-25'), []);
});
test('following the suggestions never counts as standing still', () => {
  for (const ex of Object.keys(EXERCISES)) { const h = []; for (let i = 0; i < 60; i++) { const d = E.addDays('2027-01-04', 7 * i), t = E.suggest(ex, h, d, 3, S); if (['harder'].includes(t.kind)) break; A.deepEqual(E.stuck(h, d, S), [], `${ex}, session ${i}`); h.push(ses(d, [{ ex, target: t, rating: 'good', sets: t.sets.map(s => ({ kg: s.kg, reps: s.reps })) }])); } }
});
test('a forgotten workout gets the numbers of its day and sits in the right place', () => {
  const h = [ses('2027-01-04', [en(G, 14, [10, 10, 10])]), ses('2027-01-14', [en(G, 14, [12, 12, 12])])], x = E.forgotten('A', '2027-01-11', 'f', h, P, S, {});
  A.equal(E.localDate(new Date(x.startedAt)), '2027-01-11'); A.equal(x.status, 'done'); A.deepEqual(x.entries.find(e => e.ex === G).sets.map(s => s.reps), [11, 11, 11]); A.ok(E.counts(x, S));
  A.equal(E.counted([...h, x], S).length, 3); A.deepEqual(reps(E.suggest(G, [...h, x], '2027-01-18', 3, S)), [13, 13, 13]);
  for (const e of x.entries) for (const s of e.sets) A.ok(!s.kg || LADDER.includes(s.kg));
});
test('Saturday extra: three small, different, pain-free exercises that are not in the plan, for what got the least work', () => {
  const h = fullWeeks('2027-01-04', 2), x = E.extra(h, '2027-01-16', LIBX, P, S), inPlan = P.order.flatMap(k => P.workouts[k].items.map(i => i.ex));
  A.equal(x.entries.length, 3); A.equal(new Set(x.muscles).size, 3); A.ok(x.minutes <= 15);
  for (const e of x.entries) { A.equal(EXERCISES[e.ex].rest, 'short'); A.ok(!inPlan.includes(e.ex)); A.equal(e.target.sets.length, 2); for (const s of e.target.sets) A.ok(!s.kg || LADDER.includes(s.kg)); }
  const first = x.entries[0].ex; A.ok(!E.extra(h, '2027-01-16', LIBX, P, S, { [first]: { on: true } }).entries.some(e => e.ex === first));
  A.equal(E.extra([], '2027-01-16', LIBX, P, S).entries.length, 3);
});
test('a Saturday extra counts as a session but never changes whose turn it is', () => {
  const h = [w('2027-01-04', 'A'), w('2027-01-07', 'B')], sat = w('2027-01-09', E.EXTRA), a = E.next(h, '2027-01-10', P, S), b = E.next([...h, sat], '2027-01-10', P, S);
  A.deepEqual([b.workout, b.date], [a.workout, a.date]); A.deepEqual([b.workout, b.date], ['A', '2027-01-11']); A.equal(E.counted([...h, sat], S).length, 3);
  const c = E.next([w('2027-01-04', 'A'), w('2027-01-07', 'B'), w('2027-01-11', 'A'), w('2027-01-14', 'B'), w('2027-01-16', E.EXTRA)], '2027-01-18', P, S); A.deepEqual([c.workout, c.date], ['A', '2027-01-18']);
  A.equal(E.next([sat], '2027-01-10', P, S).workout, 'A'); A.ok(!E.reminders([...h, sat], '2027-01-10', P, S).some(x => x.workout === E.EXTRA));
});
test('standing still: climbing back after a step down is progress, stopping there is not', () => {
  const L = 'lateral-raise', at = (i, kg, reps, kind) => ses(E.addDays('2027-01-04', 7 * i), [en(L, kg, reps, T(kg, reps, 6, kind))]), start = at(0, 4, [7, 6, 6], 'start');
  const up = [start, at(1, 2, [8, 8, 8], 'down'), ...[10, 12, 14, 16].map((r, i) => at(i + 2, 2, [r, r, r]))]; for (let n = 1; n <= up.length; n++) A.deepEqual(E.stuck(up.slice(0, n), E.addDays('2027-01-06', 7 * (n - 1)), S), []);
  A.deepEqual(E.stuck([start, at(1, 2, [8, 8, 8], 'down'), ...[2, 3, 4, 5].map(i => at(i, 2, [8, 8, 8]))], '2027-02-10', S), [L]);
});
