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
test('Good adds one rep, Easy adds three, never past the ceiling', () => {
  A.deepEqual(reps(next([ses('2027-01-04', [en(G, 14, [10, 10, 9])])], '2027-01-11')), [11, 11, 10]);
  A.deepEqual(reps(E.suggest('db-bench-press', [ses('2027-01-04', [en('db-bench-press', 14, [9, 9, 9], { rating: 'easy' })])], '2027-01-11', 3, S)), [12, 12, 12]);
  A.deepEqual(reps(E.suggest('db-bench-press', [ses('2027-01-04', [en('db-bench-press', 14, [9, 9, 14])])], '2027-01-11', 3, S)), [14, 14, 14]);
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
test('weeks 3 and 4 have 2 sets of everything and week 5 is normal again', () => {
  const h = []; for (let i = 0; i < 5; i++) h.push(w(E.addDays('2027-01-04', 7 * i), 'A'), w(E.addDays('2027-01-07', 7 * i), 'B'));
  const sets = d => E.build('A', 'full', h.filter(s => s.date < d), d, P, S).map(e => e.target.sets.length);
  A.deepEqual(sets('2027-01-11'), [3, 4, 3, 3, 4]); A.deepEqual(sets('2027-01-18'), [2, 2, 2, 2, 2]); A.deepEqual(sets('2027-02-01'), [3, 4, 3, 3, 4]);
});
test('chest and side shoulders get at least 4 sets in a normal week, and a new plan for muscle does the same', () => {
  const week = p => { const h = ['A', 'B'].map((k, i) => { const d = E.addDays('2027-01-04', i * 3); return ses(d, E.build(k, 'full', [], d, p, S).map(e => ({ ...e, sets: e.target.sets })), { workout: k }); }); return Object.fromEntries(E.muscles(h, '2027-01-08', require('../js/library.js').LIB, S).list.map(m => [m.id, m.sets])); };
  const m = week(P); for (const id of ['chest', 'side', 'back', 'front', 'biceps', 'triceps', 'glutes', 'quads', 'hams']) A.ok(m[id] >= 4, id + ' ' + m[id]);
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

// ---- found by simulating a year of training ----
test('one rep less than last time and tapped Good is not a tough session', () => {
  const h = [ses('2027-01-04', [en(G, 14, [10, 10, 10])])], t = next(h, '2027-01-11');
  h.push(ses('2027-01-11', [en(G, 14, [10, 9, 9], { target: t })])); const u = next(h, '2027-01-18'); A.equal(u.kind, 'reps'); A.deepEqual(reps(u), [11, 10, 10]);
  h[1].entries[0].rating = 'hard'; A.equal(next(h, '2027-01-18').kind, 'repeat');
});
test('"tough" is only said after Too hard, and an easier week in between is named', () => {
  const h = [ses('2027-01-04', [en(G, 16, [10, 10, 10])]), ses('2027-01-11', [en(G, 16, [8, 7, 7], T(16, [11, 11, 11], 9))])];
  A.match(next(h, '2027-01-18').reason, /^A few reps short last time/); h[1].entries[0].rating = 'hard'; A.match(next(h, '2027-01-18').reason, /^Last time was tough/);
  h.push(ses('2027-01-18', [en(G, 16, [8, 8], T(16, [8, 8], 1, 'easy')), en('db-bench-press', 10, [8, 8])])); A.match(next(h, '2027-01-25').reason, /before the easier week/);
  h[1].entries[0] = en(G, 16, [11, 11, 11], T(16, [11, 11, 11], 9)); A.equal(next(h, '2027-01-25').reason, 'Same weight, 1 more rep than before the easier week.');
});
test('a first set that keeps failing at the new weight is noticed, although the lighter sets go well', () => {
  const L = 'lateral-raise', h = [ses('2027-01-04', [en(L, 4, [20, 20, 20])])], ask = d => E.suggest(L, h, d, 3, S); let t = ask('2027-01-11'); A.deepEqual(kg(t), [6, 4, 4]);
  h.push(ses('2027-01-11', [en(L, [6, 4, 4], [4, 20, 20], { target: t })])); t = ask('2027-01-18'); A.equal(t.kind, 'repeat'); A.deepEqual(kg(t), [6, 4, 4]);
  h.push(ses('2027-01-18', [en(L, [6, 4, 4], [4, 20, 20], { target: t })])); t = ask('2027-01-25'); A.equal(t.kind, 'down'); A.deepEqual(kg(t), [4, 4, 4]); A.match(t.tip, /3 seconds/);
});

test('comeback says what really changes, also when rounding makes it more', () => {
  const L = 'lateral-raise', h = [ses('2027-01-04', [en(L, 4, [15, 15, 15]), en(G, 20, [10, 10, 10]), en('db-curl', 2, [9, 9, 9])])], r = (ex, d) => E.suggest(ex, h, d, 3, S).reason;
  A.equal(r(L, '2027-01-20'), 'After 16 days off: the same weight, fewer reps, one set less.');
  A.equal(E.suggest(L, h, '2027-01-20', 3, { ...S, comebackExtra: 100 }).reason, 'After 16 days off: about 10% lighter, rounded down to 2 kg, one set less.');
  A.equal(r(G, '2027-01-20'), 'After 16 days off: about 10% lighter and one set less.');
  A.equal(r('db-curl', '2027-01-20'), 'After 16 days off: the same weight and one set less.');
  h.push(ses('2027-01-20', [en('db-squat', 14, [8, 8, 8])])); A.match(r(L, '2027-01-23'), /^After 16 days off: /);
});
test('two breaks close together do not add up', () => {
  const h = [ses('2027-01-04', [en(G, 16, [10, 10, 10])])]; let t = next(h, '2027-01-18'); A.deepEqual(kg(t), [14, 14]);
  h.push(ses('2027-01-18', [en(G, 14, [10, 10], { target: t }), en('db-curl', 8, [8])])); t = next(h, '2027-02-22'); A.deepEqual(kg(t), [12, 12]); A.deepEqual(t.pre.map(s => s.kg), [16, 16, 16]);
  h.push(ses('2027-02-22', [en(G, 12, [10, 10], { target: t }), en('db-curl', 8, [8])])); t = next(h, '2027-03-10'); A.deepEqual(kg(t), [12, 12], 'never more than last time'); A.match(t.reason, /the same weight/);
  h[2].entries[0].rating = 'hard'; A.deepEqual(kg(next(h, '2027-03-10')), [10, 10], 'too hard, so lighter');
});
test('an exercise you left out for 4 weeks while training on starts where you left it', () => {
  const h = [ses('2027-01-04', [en(G, 14, [15, 15, 15]), en('push-up', 0, [12, 12, 12])]), ...[11, 18, 25].map(d => ses(`2027-01-${d}`, [en('db-squat', 14, [8, 8, 8])])), ses('2027-02-01', [en('db-squat', 14, [8, 8, 8])])];
  let t = next(h, '2027-02-04'); A.equal(t.kind, 'repeat'); A.deepEqual([kg(t), reps(t)], [[14, 14, 14], [15, 15, 15]]); A.match(t.reason, /^Last done 4 weeks ago/);
  A.deepEqual(reps(E.suggest('push-up', h, '2027-02-04', 3, S)), [12, 12, 12]); A.equal(next(h.slice(0, 3), '2027-01-25').kind, 'up');
});

test('sets with different weights never get stuck: the lightest ones follow', () => {
  const t = (w, r) => next([ses('2027-01-04', [en(G, w, r)])], '2027-01-11');
  A.deepEqual(kg(t([10, 12, 14], [15, 15, 15])), [12, 12, 14]); A.deepEqual(kg(t([18, 16, 16], [12, 12, 12])), [18, 18, 18]); A.deepEqual(kg(t([20, 16, 16], [9, 12, 12])), [20, 18, 18]);
  A.deepEqual(kg(t([18, 16, 16], [12, 12, 11])), [18, 16, 16]);
});
test('stopping after one set of the new weight does not move the other sets up', () => {
  const up1 = T(0, [9, 15, 15], 6, 'up'); up1.target.sets.forEach((s, i) => s.kg = i ? 14 : 16);
  const t = next([ses('2027-01-04', [en(G, 14, [15, 15, 15])]), ses('2027-01-11', [en(G, [16], [9], up1), en('db-squat', 10, [8, 8])])], '2027-01-18'); A.deepEqual(kg(t), [16, 14, 14]); A.deepEqual(reps(t), [10, 15, 15]);
});
test('never promises more reps when the target is the same', () => {
  const t = next([ses('2027-01-04', [en(G, 16, [12, 12, 11])])], '2027-01-11', 2); A.deepEqual(reps(t), [12, 12]); A.equal(t.reason, 'Same again. With 12 reps on every set, the weight goes up.');
});
test('back at the old weight after a break never asks for more reps than you had there', () => {
  const h = [ses('2027-01-04', [en(G, 20, [6, 6, 6])])]; let t = next(h, '2027-01-20'); h.push(ses('2027-01-20', [en(G, 18, [8, 8, 8], { target: { ...t, sets: [0, 1, 2].map(() => ({ kg: 18, reps: 8, min: 6 })) } })]));
  t = next(h, '2027-01-27'); A.equal(t.kind, 'return'); A.deepEqual([kg(t), reps(t)], [[20, 20, 20], [6, 6, 6]]);
});

test('a first guess that is far too heavy is fixed in one go, not 2 kg at a time with repeats in between', () => {
  const h = [ses('2027-01-04', [en(G, 14, [3, 3, 2], { rating: 'hard', ...T(14, [8, 8, 8], 6, 'start') })])]; let t = next(h, '2027-01-11'); A.equal(t.kind, 'down'); A.deepEqual(kg(t), [12, 12, 12]);
  h.push(ses('2027-01-11', [en(G, 12, [4, 3, 3], { rating: 'hard', target: t })])); t = next(h, '2027-01-18'); A.equal(t.kind, 'down'); A.ok(kg(t)[0] < 12); A.match(t.reason, /starting guess was heavy/);
  const x = E.suggest('db-hip-thrust', [ses('2027-01-04', [en('db-hip-thrust', 18, [1, 1, 1], { rating: 'hard', ...T(18, [8, 8, 8], 6, 'start') })])], '2027-01-11', 3, S); A.deepEqual(kg(x), [14, 14, 14]); A.equal(x.reason, 'The starting guess was heavy, so 4 kg lighter.');
});
test('a new exercise starts near what you lift on a similar one, on the careful side', () => {
  const bench = (w, d = '2027-01-04') => [ses(d, [en('db-bench-press', w, [8, 8, 8])])], f = (h, d = '2027-01-11') => E.suggest('floor-press', h, d, 3, S);
  A.deepEqual(kg(f(bench(24))), [20, 20, 20]); A.match(f(bench(24)).reason, /from your dumbbell bench press/); A.deepEqual(kg(f(bench(12))), [12, 12, 12]); A.deepEqual(kg(f(bench(8))), [8, 8, 8]);
  A.deepEqual(kg(f(bench(24), '2027-02-01')), [12, 12, 12]); A.deepEqual(kg(E.suggest('calf-raise', bench(24), '2027-01-11', 3, S)), [14, 14, 14]);
});

test('pain: a set at the weight that hurt is not suggested again if you went on lighter', () => {
  const h = [ses('2027-01-04', [en(G, 20, [10, 10, 10])]), ses('2027-01-11', [en(G, [20, 12, 12], [6, 8, 8], { pain: true })])];
  A.deepEqual(kg(E.suggest(G, h, '2027-01-18', 3, S, true)), [12, 12, 12]); A.deepEqual(kg(E.suggest(G, h, '2027-01-18', 2, { ...S, easyFrom: '2027-01-18' }, true)), [12, 12]);
  A.deepEqual(kg(E.suggest(G, [ses('2027-01-04', [en(G, 14, [8, 8, 8], { rating: 'easy', pain: true, ...T(14, [8, 8, 8], 6, 'start') })])], '2027-01-11', 3, S, true)), [14, 14, 14], 'an easy first guess does not go up either');
});
test('pain that is over: 2 kg a session back to where you were, and nothing goes up before you say so', () => {
  const h = [ses('2027-01-04', [en(G, 20, [10, 10, 10])]), ses('2027-01-11', [en(G, 14, [8, 8, 8], { pain: true })])]; let t = E.suggest(G, h, '2027-01-18', 3, S, true); A.equal(t.kind, 'hold'); A.deepEqual(kg(t), [14, 14, 14]);
  h.push(ses('2027-01-18', [en(G, 14, [8, 8, 8], { target: t })])); const seen = [];
  for (const d of ['2027-01-25', '2027-02-01', '2027-02-08']) { t = next(h, d); seen.push(t.reason, kg(t)[0]); h.push(ses(d, [en(G, kg(t)[0], reps(t), { target: t })])); }
  A.deepEqual(seen, ['Working back up after the pain.', 16, 'Working back up after the pain.', 18, 'Back to 20 kg, where you were before the pain.', 20]); A.equal(next(h, '2027-02-15').kind, 'reps');
});
test('pain in the middle of coming back from a break does not lose the way back', () => {
  const h = [ses('2027-01-04', [en(G, 20, [10, 10, 10])])]; let t = next(h, '2027-02-04'); h.push(ses('2027-02-04', [en(G, 16, [10, 10, 10], { target: t })]));
  t = E.suggest(G, h, '2027-02-11', 3, S, true); A.deepEqual(kg(t), [16, 16, 16]); h.push(ses('2027-02-11', [en(G, 16, [10, 10, 10], { target: t })])); A.deepEqual(kg(next(h, '2027-02-18')), [18, 18, 18]);
});

test('weeks 3 and 4 take about half an hour, and no exercise is dropped', () => {
  const h = []; for (let i = 0; i < 2; i++) h.push(ses(E.addDays('2027-01-04', 7 * i), three), ses(E.addDays('2027-01-07', 7 * i), three, { workout: 'B' }));
  for (const [k, d] of [['A', '2027-01-18'], ['B', '2027-01-21']]) { const e = E.build(k, 'full', h, d, P, S); A.equal(e.length, P.workouts[k].items.length); A.ok(E.minutes(e, 'full', S) <= 32, k + E.minutes(e, 'full', S)); A.ok(E.minutes(E.build(k, 'mid', h, d, P, S), 'mid', S) <= E.minutes(e, 'full', S), 'medium is never longer than full'); }
});
test('the time limit also holds when a pair is split because the weights differ', () => {
  const p = structuredClone(P); p.workouts.B.items.forEach(i => i.sets = 5); const h = [ses('2027-01-04', [en('db-curl', 8, [9, 9, 9]), en('overhead-triceps', 12, [9, 9, 9])], { workout: 'B' })];
  for (const [m, max] of [['full', 45], ['mid', 30]]) A.ok(E.minutes(E.build('B', m, h, '2027-01-11', p, S), m, S) <= max);
  const q = structuredClone(P); q.workouts.B.items = [{ ex: 'db-curl', sets: 5, pair: 'a' }, { ex: 'overhead-triceps', sets: 5, pair: 'a' }, { ex: 'squeeze-press', sets: 5 }, { ex: 'calf-raise', sets: 5 }];
  const e = E.build('B', 'mid', h, '2027-01-11', q, S); A.ok(e.some(x => x.split)); A.ok(E.minutes(e, 'mid', S) <= 30);
});

test('easier week: after "Not now" a steady trainee is not asked every two weeks', () => {
  const h = [], asked = []; let no; for (let i = 0; i < 40; i++) for (const d of [0, 3]) { const day = E.addDays('2027-01-04', i * 7 + d); if (E.easierWeek(h, day, S, no)) { asked.push(day); no = day; } h.push(ses(day, [en(G, 14, [8 + i % 3, 9, 9])])); }
  A.ok(asked.length >= 3 && asked.length <= 4, asked.join());
});

test('outgrown: slower, then a pause where it is hard, then a named harder exercise, and always a next step', () => {
  const tips = ex => { const h = [], out = []; let d = '2027-01-04'; for (let i = 0; i < 30; i++) { const t = E.suggest(ex, h, d, 3, S), kg = E.isBody(ex) ? 0 : 32; if (t.kind === 'harder') out.push(t.tip); h.push(ses(d, [en(ex, kg, E.isBody(ex) ? [20, 20, 20] : [12, 12, 12], { target: t })])); d = E.addDays(d, 7); } return [...new Set(out)]; };
  A.deepEqual(tips(G), ['Take 3 seconds to lower each rep.', 'Pause 2 seconds at the bottom and keep the slow lowering.', 'Time to swap to dumbbell squat, which is harder.']);
  A.match(tips('one-arm-row')[1], /^Hold 2 seconds at the top/); A.match(tips('push-up')[2], /dumbbell bench press/);
  for (const [k, x] of Object.entries(EXERCISES)) { A.ok(!x.then || (EXERCISES[x.then] && x.then !== k), k); A.ok(tips(k).length >= 2, k); }
});
// ---- effort: sets close enough to the limit to grow (RESEARCH.md) ----
test('Easy goes up to the next weight early, but only if that still leaves a normal set', () => {
  const t = (ex, w, r, o = { rating: 'easy' }) => E.suggest(ex, [ses('2027-01-04', [en(ex, w, r, o)])], '2027-01-11', 3, S), B = 'db-bench-press';
  let x = t(G, 14, [10, 10, 10]); A.equal(x.kind, 'up'); A.deepEqual(kg(x), [16, 16, 16]); A.match(x.reason, /^It felt easy, so all sets go up to 16 kg/); A.ok(reps(x).every(r => r >= 8 && r <= 10));
  x = t(B, 12, [9, 9, 9]); A.deepEqual([kg(x), reps(x)], [[12, 12, 12], [12, 12, 12]], 'a big step for the arms: more reps first'); A.deepEqual(kg(t(B, 12, [13, 13, 13])), [14, 14, 14]);
  A.deepEqual(kg(t('lateral-raise', 4, [12, 12, 12])), [4, 4, 4]); A.deepEqual(kg(t(G, 32, [10, 10, 10])), [32, 32, 32]); A.deepEqual(kg(t(G, 14, [10, 10, 10], { rating: 'good' })), [14, 14, 14]);
});
test('a last set well past its target counts as easy, unless it was Too hard or another weight', () => {
  const o = { ...T(14, [9, 9, 9], 8) }, t = (r, more = {}) => next([ses('2027-01-04', [en(G, 14, r, { ...o, ...more })])], '2027-01-11');
  let x = t([9, 9, 13]); A.deepEqual(kg(x), [16, 16, 16]); A.match(x.reason, /reps to spare on the last set/); A.equal(t([9, 9, 13], { rating: 'hard' }).kind, 'repeat');
  x = t([9, 9, 11]); A.deepEqual([kg(x), reps(x)], [[14, 14, 14], [11, 11, 11]]); A.match(x.reason, /the others catch up/);
  A.deepEqual(reps(next([ses('2027-01-04', [en(G, 12, [9, 9, 9], o)])], '2027-01-11')), [10, 10, 10]);
});
test('after a jump the reps fit the exercise: a squat lifts you as well, a lateral raise hardly', () => {
  const t = (ex, w, r) => reps(E.suggest(ex, [ses('2027-01-04', [en(ex, w, [r, r, r])])], '2027-01-11', 3, S))[0];
  A.equal(t(G, 16, 12), 10); A.equal(t('db-bench-press', 16, 12), 7); A.equal(t('lateral-raise', 4, 20), 7); A.equal(t('lateral-raise', 2, 20), 6);
  for (const [k, x] of Object.entries(EXERCISES)) A.ok(x.load === 'body' ? x.own === undefined : x.own > 0, k);
});
test('after a break a light dumbbell keeps its weight and loses reps instead, and the reps come back', () => {
  const h = [ses('2027-01-04', [en('lateral-raise', 4, [15, 15, 15]), en(G, 20, [10, 10, 10])])], f = (ex, d, o) => E.suggest(ex, h, d, 3, { ...S, ...o }), on = {};
  A.deepEqual(kg(f('lateral-raise', '2027-01-20', { comebackExtra: 100 })), [2, 2]); let t = f('lateral-raise', '2027-01-20', on); A.deepEqual([kg(t), reps(t)], [[4, 4], [12, 12]]); A.equal(t.reason, 'After 16 days off: the same weight, fewer reps, one set less.');
  A.deepEqual(kg(f(G, '2027-01-20', on)), [18, 18]); t = f('lateral-raise', '2027-02-04', on); A.deepEqual([kg(t), reps(t)], [[4, 4], [9, 9]]);
  for (const [ex, w, pct] of [['db-curl', 8, 10], ['db-curl', 6, 20]]) { const x = E.suggest(ex, [ses('2027-01-04', [en(ex, w, [10, 10, 10])])], pct === 10 ? '2027-01-20' : '2027-02-04', 3, S); A.deepEqual(kg(x), [w - 2, w - 2]); }
  const L = 'lateral-raise', go = (d, r) => { const x = E.suggest(L, h, d, 3, S); h.push(ses(d, [en(L, 4, r || reps(x), { target: x })])); return x; };
  go('2027-02-04'); t = go('2027-02-11'); A.deepEqual([kg(t), reps(t)], [[4, 4, 4], [12, 12, 12]]); A.match(t.reason, /working the reps back up/); t = go('2027-02-18'); A.deepEqual(reps(t), [15, 15, 15]); A.ok(!t.pre); A.deepEqual(reps(go('2027-02-25')), [16, 16, 16]);
  h.length = 1; go('2027-01-20'); t = f(L, '2027-02-05'); A.deepEqual([kg(t), reps(t)], [[4, 4], [12, 12]], 'a second break does not take the reps off twice');
});
test('made-up lifters: most sets end 0 to 4 reps from the limit, and hardly any fall under 6 reps', () => {
  let seed = 5, n = 0, near = 0, low = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const ex of [G, 'db-bench-press', 'one-arm-row', 'lateral-raise', 'bulgarian-split-squat', 'db-curl']) for (let k = 0; k < 40; k++) {
    // How strong they really are, and how much of their body really counts, is not what the app assumes
    const own = EXERCISES[ex].own * (.7 + .9 * rnd()), h = []; let max = (EXERCISES[ex].start + own) * 1.27 * (.92 + .5 * rnd()), d = '2027-01-04';
    for (let i = 0; i < 16; i++) { const t = E.suggest(ex, h, d, 3, S); let left, tired = 0;
      const sets = t.sets.map((x, j) => { const can = Math.max(1, Math.floor(30 * (max / (x.kg + own) - 1) - tired)); let r = Math.min(x.reps, can); if (j === 2 && i && can - r > 2) r = can - 2 - Math.floor(rnd() * 2); left = can - r; tired += left < 4 ? 1 : .4; if (i > 1) { n++; near += left <= 4; low += r < 6; } return { kg: x.kg, reps: r }; });
      h.push(ses(d, [{ ex, target: t, sets, rating: left >= 4 ? 'easy' : left ? 'good' : 'hard' }])); d = E.addDays(d, 7); max *= 1.008; } }
  A.ok(near / n > .85, 'near the limit: ' + near / n); A.ok(low / n < .03, 'under 6 reps: ' + low / n);
});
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
test('a day from the plan is never called a backup day', () => { const x = E.next([w('2026-12-28', 'A')], '2027-01-07', P, S); A.equal(x.date, '2027-01-07'); A.equal(x.workout, 'B'); A.equal(x.backup, false); });
test('coming sessions alternate, avoid Tuesday and Friday and back-to-back days', () => { for (let i = 0; i < 14; i++) for (const p of [P, GEN({ days: [0, 3, 5] }), GEN({ days: [2, 6] })]) { const u = E.upcoming([w('2027-01-04', 'A')], E.addDays('2027-01-04', i), p, S, {}, 6); u.forEach((x, j) => { A.ok(![1, 4].includes(E.dow(x.date))); if (j) A.ok(E.daysBetween(u[j - 1].date, x.date) >= 2, u[j - 1].date + ' ' + x.date); }); } });
test('move choices never include Tuesday, Friday or a day you already trained', () => { for (const x of E.moveDays([w('2027-01-04', 'A')], '2027-01-04', P, S, {}, 'B')) { A.ok(![1, 4].includes(E.dow(x.date))); A.notEqual(x.date, '2027-01-04'); } });
test('generator: the usual answers give the starting plan', () => { const g = GEN(); for (const k of ['A', 'B']) { A.deepEqual(g.workouts[k].items, P.workouts[k].items); A.equal(g.workouts[k].day, P.workouts[k].day); } });
test('generator: every combination is valid, fits the time, respects equipment and focus', () => {
  const foc = [[], ...Object.keys(GROUPS).map(g => [g]), ['chest', 'back'], ['biceps', 'triceps']];
  for (const goal of ['muscle', 'strength', 'habit']) for (const days of [[0, 3], [2, 5], [0, 3, 5]]) for (const time of [15, 30, 45]) for (const bench of [true, false]) for (const focus of foc) {
    const g = GEN({ goal, days, time, bench, focus }), n = JSON.stringify({ goal, days, time, bench, focus }); A.ok(E.validPlan(g), n); A.equal(g.order.length, days.length);
    for (const wo of Object.values(g.workouts)) { const ids = wo.items.map(i => i.ex); A.equal(new Set(ids).size, ids.length, n); if (!bench) A.ok(!ids.some(i => NEEDS_BENCH.includes(i)), n);
      if (focus.length) A.equal(LIB[ids[0]].group === focus[0] || focus.includes(LIB[ids[0]].group), true, n + ids);
      const mode = time === 15 ? 'short' : time === 30 ? 'mid' : 'full', m = E.minutes(wo.items.map(x => ({ ...x, target: { sets: Array(x.sets).fill({ kg: 10, reps: 8 }) }, sets: [] })), mode, S); A.ok(m <= Math.max(time, 16), n + ' ' + m); } }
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

// ---- found by simulating: plans and swaps ----
test('a 15 minute plan is three exercises with 2 sets, so legs, push and pull are all in it', () => {
  for (const w of Object.values(GEN({ time: 15 }).workouts)) { A.deepEqual(w.items.map(i => i.sets), [2, 2, 2]); const g = w.items.map(i => LIB[i.ex].group); A.ok(g.includes('squat') && g.includes('back') && (g.includes('chest') || g.includes('press')), g.join()); }
});
test('swaps you reported pain on come last', () => {
  const a = E.alternatives(G, [], LIB, 3); A.deepEqual(E.alternatives(G, [], LIB, 3, { [a[0]]: { on: true } }).slice(0, 2), a.slice(1, 3)); A.ok(E.alternatives(G, [], LIB, 20, { [a[0]]: { on: true } }).includes(a[0])); A.deepEqual(E.alternatives(G, [], LIB, 3, { [a[0]]: { on: false } }), a);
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
test('the star in the history marks the workouts with a new heaviest weight, the same ones as on the finish page', () => {
  const list = [], ex = ['goblet-squat', 'one-arm-row', 'push-up']; for (let i = 0; i < 30; i++) list.push(ses(E.addDays('2026-10-01', i * 3), ex.slice(i % 2).map((x, k) => en(x, k === 2 || x === 'push-up' ? 0 : 10 + 2 * ((i * 7 + k * 3) % 5), [8 + i % 4, 8, 8]))));
  const want = list.filter(s => E.records(s, list).some(r => r.kind === 'weight')).map(s => s.id), got = E.heaviest(list); A.ok(want.length > 1 && want.length < 15); A.deepEqual(list.filter(s => got.has(s.id)).map(s => s.id), want);
  A.equal(E.heaviest([{ ...list[0], deletedAt: 'x' }]).size, 0);
});
test('no weight never counts as a weight change, and records are about reps', () => {
  A.equal(E.changes([{ ex: G, target: { sets: [{ kg: 14 }] }, sets: [] }, { ex: PU, target: { sets: [{ kg: 0 }] }, sets: [] }, { ex: G, target: { sets: [{ kg: 14 }] }, sets: [] }]), 0);
  const a = ses('2027-01-04', [body([8, 8, 8])]), b = ses('2027-01-11', [body([10, 8, 8])]); A.deepEqual(E.records(b, [a, b]), [{ ex: PU, kind: 'reps', kg: 0, reps: 10 }]); A.deepEqual(E.series(PU, [a, b]).map(x => x.score), [8, 10]);
});
const EARLY = ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'].map(d => ses(d, [en('calf-raise', 14, [9, 9, 9])])); // so the drops below are not in weeks 3 and 4
const EX5 = ['goblet-squat', 'db-bench-press', 'one-arm-row', 'romanian-deadlift'], drops = n => [...EARLY, ...[['2027-01-04', 10], ['2027-01-11', 8], ['2027-01-18', 6]].map(([d, r], i) => ses(d, EX5.map((x, j) => en(x, 14, j < n ? [r, r, r] : [10 + i, 10 + i, 10 + i], T(14, j < n ? [10, 10, 10] : [10 + i, 10 + i, 10 + i], j < n ? 9 : 5)))))];
test('easier week: suggested when 3 exercises drop twice in a row, not for 2, not after "not now"', () => {
  A.equal(E.easierWeek(drops(3), '2027-01-25', S).kind, 'drop'); A.equal(E.easierWeek(drops(2), '2027-01-25', S), null); A.equal(E.easierWeek(drops(3).slice(0, 6), '2027-01-18', S), null);
  A.equal(E.easierWeek(drops(3), '2027-01-25', S, '2027-01-20'), null); A.equal(E.easierWeek(drops(3), '2027-02-20', S), null, 'after a break the comeback rule is in charge');
  A.equal(E.easierWeek(drops(3), '2027-01-25', { ...S, easyFrom: '2027-01-25' }), null); A.equal(E.easierWeek([], '2027-01-25', S), null);
});
test('easier week: not offered in weeks 3 and 4, which are already short, but in week 5 if it is still needed', () => {
  const h = [ses('2027-01-04', [en('calf-raise', 14, [9, 9, 9])]), ...drops(3).slice(4).map(x => ({ ...x, date: E.addDays(x.date, 7) }))];
  A.equal(E.phase(h, '2027-01-28', S).week, 4); A.equal(E.easierWeek(h, '2027-01-28', S), null); A.equal(E.easierWeek(h, '2027-02-01', S).kind, 'drop');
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

// ---- the Home Screen widget ----
test('widget: every day of four weeks has a workout and a day, never in the past, on a Tuesday or on a Friday', () => {
  for (let i = 0; i < 14; i++) for (const h of [[], [w('2027-01-04', 'A')], [w('2027-01-04', 'A'), w('2027-01-07', 'B')], [w('2026-12-01', 'B')]]) {
    const d = E.addDays('2027-01-07', i), l = E.ahead(h, d, P, S); A.equal(l.length, 28); A.equal(l[0].from, d);
    for (const x of l) { A.ok(P.workouts[x.workout]); A.ok(x.date >= x.from); A.ok(!D_NEVER.includes(E.dow(x.date))); }
  }
});
test('widget: says the same as Today, done only on the day itself, and a planned day is never called a backup', () => {
  const h = [w('2027-01-04', 'A')], l = E.ahead(h, '2027-01-04', P, S), x = E.next(h, '2027-01-04', P, S);
  A.deepEqual([l[0].workout, l[0].date, l[0].done], [x.workout, x.date, true]); A.ok(l.slice(1).every(y => !y.done)); A.deepEqual([l[3].from, l[3].date, l[3].backup], ['2027-01-07', '2027-01-07', false]);
  A.equal(l[5].date, '2027-01-09'); A.ok(l[5].backup); // Thursday passed: Saturday is the backup
  const m = E.ahead([], '2027-01-04', P, S, { A: { to: '2027-01-06', at: '2027-01-04T08:00:00.000Z' } }); A.deepEqual([m[0].date, m[0].backup], ['2027-01-06', false]);
});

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
