// Saving, tested without a screen: several tabs, a slow or broken database, a full phone, damaged and old copies.
const test = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../js/store.js'), 'utf8') + '\n;globalThis.Store = Store;', Engine = require('../js/engine.js');
const PRE = 'training/v1/', later = ms => new Promise(r => setTimeout(r, ms)), copy = o => JSON.parse(JSON.stringify(o));

// One browser (or phone) with any number of tabs. room: how many characters fit.
function browser({ room = Infinity } = {}) {
  const data = new Map(), tabs = [];
  const ls = { room, data, api: tab => new Proxy({}, {
    get: (_, k) => k === 'getItem' ? x => data.has(x) ? data.get(x) : null : k === 'removeItem' ? x => { data.delete(x); }
      : k === 'setItem' ? (x, v) => { if ([...data].reduce((n, [a, b]) => n + (a === x ? 0 : b.length), 0) + v.length > ls.room) throw new Error('QuotaExceeded'); data.set(x, String(v)); for (const t of tabs) if (t !== tab) setTimeout(() => t.fire('storage', { key: x, newValue: String(v) }), 1); }
      : k === 'length' ? data.size : k === 'key' ? i => [...data.keys()][i] : undefined,
    ownKeys: () => [...data.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }) };
  return { ls, tabs };
}
// docs: path -> document or damaged text. on: is it reachable. cached: answers from memory only. hang: never answers a save.
const database = (docs = {}) => { const d = { docs, on: true, readable: true, cached: false, hang: false, writes: 0, api: {
  doc: p => ({ set: async x => { if (d.hang) return new Promise(() => {}); if (!d.on) throw { code: 'unavailable' }; d.writes++; d.docs[p] = copy(x); } }),
  collection: c => ({ limit: () => ({ get: async () => { if (!d.on || !d.readable) throw { code: 'unavailable' }; return { metadata: { fromCache: d.cached }, docs: d.cached ? [] : Object.entries(d.docs).filter(([p]) => p.startsWith(c + '/')).map(([p, x]) => ({ id: p.slice(c.length + 1), data: () => x })) }; } }) }) } }; return d; };
async function open(b, db, { phone = false, wait = 30 } = {}) {
  const on = {}, tab = { fire: (n, e) => (on[n] || []).forEach(f => f(e)) }, listen = (n, f) => (on[n] = on[n] || []).push(f);
  const document = { visibilityState: 'visible', addEventListener: listen };
  const w = { Engine, Phone: { on: phone }, localStorage: b.ls.api(tab), document, addEventListener: listen, navigator: {}, claude: { use: async () => db ? db.api : null }, setTimeout: (f, ms) => setTimeout(f, ms).unref(), clearTimeout, console };
  w.window = w; vm.runInNewContext(src, w); b.tabs.push(tab); tab.S = w.Store; tab.doc = document; w.Store.init(); await later(wait);
  tab.close = () => b.tabs.splice(b.tabs.indexOf(tab), 1); return tab;
}
let clock = Date.now() - 864e5; const at = () => new Date(clock += 90000).toISOString();
const workout = (id = '2026-12-23-aaa', ex = ['goblet-squat', 'db-bench-press']) => ({ id, type: 'lift', workout: 'A', mode: 'full', status: 'active', date: id.slice(0, 10), startedAt: id.slice(0, 10) + 'T18:00:00.000Z', entries: ex.map(x => ({ ex, ...{ ex: x }, target: { kind: 'start', reason: '', sets: [1, 2, 3].map(() => ({ kg: 14, reps: 8 })) }, sets: [], rating: null, skipped: false })) });
const P = 'sessions/2026-12-23-aaa', log = (t, reps, e = 0, p = P) => { const s = copy(t.S.get(p)); s.entries[e].sets.push({ kg: 14, reps, at: at() }); return t.S.put(p, s); };
const reps = d => d.entries.map(e => e.sets.map(s => s.reps).join()).join('|');

test('two tabs: a set logged in an old tab never removes the sets from the other', async () => {
  const b = browser(), db = database(), one = await open(b, db), two = await open(b, db);
  one.S.put(P, workout()); await later(5); log(one, 8); log(one, 9); await later(5);
  A.equal(reps(two.S.get(P)), '8,9|');
  b.tabs.length = 0; // the tabs stop hearing each other, as when one of them sleeps
  log(one, 10); log(two, 11); log(two, 5, 1); await later(700);
  A.equal(reps(db.docs[P]), '8,9,10,11|5');
});
test('two phones: sets logged without internet on one are added to what the other saved', async () => {
  const db = database(), one = await open(browser(), db); one.S.put(P, workout()); log(one, 8); await later(500);
  const two = await open(browser(), db); A.equal(reps(two.S.get(P)), '8|');
  db.on = false; log(one, 9); await later(20); db.on = true; log(two, 10); await later(500);
  one.fire('online'); await later(500); A.equal(reps(db.docs[P]), '8,9,10|'); A.equal(reps(one.S.get(P)), '8,9,10|');
  two.fire('online'); await later(300); A.equal(reps(two.S.get(P)), '8,9,10|');
});
test('a set you deleted stays deleted, also when an old copy still has it', async () => {
  const b = browser(), db = database(), one = await open(b, db); one.S.put(P, workout()); log(one, 8); log(one, 9); await later(500);
  const old = copy(db.docs[P]), s = copy(one.S.get(P)); s.entries[0].sets.splice(0, 1); one.S.put(P, s); await later(500); one.close();
  db.docs[P] = old; const two = await open(b, db); await later(400); A.equal(reps(two.S.get(P)), '9|'); A.equal(reps(db.docs[P]), '9|');
  const t = copy(two.S.get(P)); t.entries[0].sets.unshift(old.entries[0].sets[0]); two.S.put(P, t); await later(400); A.equal(reps(db.docs[P]), '8,9|'); A.deepEqual(db.docs[P].gone, []);
});
test('a copy written by the app from before "gone" is never mixed, the newest wins', async () => {
  const db = database({ [P]: { ...workout(), updatedAt: '2026-12-22T18:30:00.000Z' } }), b = browser();
  const old = workout(); old.entries[0].sets = [{ kg: 14, reps: 8, at: at() }]; old.updatedAt = '2026-12-22T18:20:00.000Z'; b.ls.data.set(PRE + P, JSON.stringify(old));
  const t = await open(b, db); A.equal(reps(t.S.get(P)), '|');
});
test('one damaged document never hides the others, and is kept', async () => {
  const good = { ...workout(), updatedAt: at() }, db = database({ 'sessions/bad1': null, 'sessions/bad2': { id: 'bad2', date: '2026-12-01', entries: [null] }, 'sessions/bad3': 'half a fi', [P]: good, 'meta/easier': { from: 5, updatedAt: at() }, 'meta/planlog': { list: 7 } });
  const t = await open(browser(), db); A.equal(t.S.list('sessions').length, 1); A.equal(t.S.loaded, true); A.equal(t.S.damaged.length, 5); A.equal(t.S.status(), 'cloud');
  A.deepEqual(db.docs['sessions/bad2'], { id: 'bad2', date: '2026-12-01', entries: [null] });
  t.S.put('meta/easier', { from: '2026-12-23' }); await later(400);
  A.equal(db.docs['meta/easier'].from, '2026-12-23'); const kept = Object.entries(db.docs).find(([k]) => k.startsWith('archive/')); A.equal(kept[1].from, 'meta/easier'); A.equal(kept[1].doc.from, 5);
});
test('a damaged copy in this browser is replaced by the good one from the database', async () => {
  const b = browser(), db = database({ [P]: { ...workout(), updatedAt: at() } }); b.ls.data.set(PRE + P, '{"id":"2026-12-2'); b.ls.data.set(PRE + '_dirty', '[oops');
  const t = await open(b, db); A.equal(t.S.list('sessions').length, 1); A.equal(t.S.damaged.length, 0); A.equal(JSON.parse(b.ls.data.get(PRE + P)).id, '2026-12-23-aaa');
});
test('the database is never written before it has been read', async () => {
  const plan = { ...copy(require('../js/data.js').DEFAULT_PLAN), note: 'mine', updatedAt: at() }, db = database({ 'meta/plan': plan, 'meta/settings': { restLong: 120, updatedAt: at() } }); db.readable = false;
  const t = await open(browser(), db, { phone: true }); t.S.put('meta/settings', { sound: 0 }); await later(100); A.equal(db.writes, 0); A.equal(db.docs['meta/settings'].restLong, 120);
  db.readable = true; t.fire('online'); await later(200); A.equal(t.S.get('meta/plan').note, 'mine'); A.equal(db.docs['meta/settings'].sound, 0); A.equal(db.docs['meta/settings'].restLong, 120, 'numbers from before are kept');
});
test('an answer from memory only does not count as reading', async () => {
  const db = database({ [P]: { ...workout(), updatedAt: at() } }); db.cached = true; const t = await open(browser(), db); t.S.put('meta/settings', { sound: 0 }); await later(400); A.equal(db.writes, 0);
  db.cached = false; t.fire('online'); await later(400); A.equal(t.S.list('sessions').length, 1); A.equal(db.docs['meta/settings'].sound, 0);
});
test('in the iPhone app a set is on its way to the file at once', async () => {
  const db = database(), t = await open(browser(), db, { phone: true }); t.S.put(P, workout()); log(t, 8); await later(0); await later(110); A.equal(reps(db.docs[P]), '8|');
  const s = db.docs[P]; log(t, 9); A.notEqual(db.docs[P], s, 'saved in the same moment'); A.equal(reps(db.docs[P]), '8,9|');
});
test('leaving the page saves at once', async () => {
  const db = database(), t = await open(browser(), db); t.S.put(P, workout()); A.equal(db.writes, 0); t.doc.visibilityState = 'hidden'; t.fire('visibilitychange'); await later(5); A.equal(db.writes, 1);
});
test('a full phone: said out loud while a set is at risk, and over once it is stored', async () => {
  const b = browser({ room: 900 }), db = database(), t = await open(b, db); db.on = false; t.S.put(P, workout()); for (let i = 0; i < 12; i++) log(t, 8); await later(10);
  A.equal(t.S.status(), 'risk'); db.on = true; await later(2600); A.equal(t.S.status(), 'cloud'); A.equal(db.docs[P].entries[0].sets.length, 12);
  t.close(); const u = await open(b, db); A.equal(u.S.get(P).entries[0].sets.length, 12);
  db.on = false; b.ls.room = 1e6; log(u, 9); await later(10); A.notEqual(u.S.status(), 'risk');
});
test('the clock set back does not make a new set lose from an old copy', async () => {
  const db = database({ [P]: { ...workout(), gone: [], updatedAt: '2030-01-01T00:00:00.000Z' } }), t = await open(browser(), db); log(t, 8); await later(400); A.equal(reps(db.docs[P]), '8|'); A.ok(db.docs[P].updatedAt > '2030-01-01T00:00:00.000Z');
});
test('a newer format is not marked as an older one', async () => {
  const db = database({ [P]: { ...workout(), v: 7, fresh: { a: 1 }, updatedAt: at() } }), t = await open(browser(), db); log(t, 8); await later(400); A.equal(db.docs[P].v, 7); A.deepEqual(db.docs[P].fresh, { a: 1 });
});

// ---- backups ----
const full = async () => { const t = await open(browser(), database()); t.S.put(P, workout()); log(t, 8); t.S.put('sessions/2026-12-20-bbb', workout('2026-12-20-bbb')); t.S.put('meta/settings', { restLong: 105, tone: 'soft' }); return { t, text: t.S.exportText() }; };
test('a backup moves to an empty phone, twice does nothing, and an older one changes nothing', async () => {
  const { t, text } = await full(), db = database(), n = await open(browser(), db, { phone: true }); let r = n.S.readBackup(text); A.deepEqual([r.add.length, r.newer.length, r.bad.length], [3, 0, 0]); n.S.applyBackup(r); await later(150);
  A.equal(reps(db.docs[P]), '8|'); A.equal(db.docs['meta/settings'].tone, 'soft'); r = n.S.readBackup(text); A.deepEqual([r.add.length, r.newer.length, r.same.length], [0, 0, 3]);
  log(n, 9); r = n.S.readBackup(text); A.equal(r.newer.length, 0); n.S.applyBackup(r); A.equal(reps(n.S.get(P)), '8,9|');
  log(t, 12); r = n.S.readBackup(JSON.stringify(t.S.exportAll())); A.deepEqual(copy(r.newer), [P]); n.S.applyBackup(r); await later(150); A.equal(reps(db.docs[P]), '8,9,12|', 'sets from both'); A.equal(Object.keys(db.docs).filter(k => k.startsWith('archive/')).length, 1);
});
test('a backup pasted from Notes, with other quotes and text around it, still works', async () => {
  const { t, text } = await full(), n = await open(browser(), database());
  A.equal(n.S.readBackup('\uFEFF' + text).add.length, 3); A.equal(n.S.readBackup('My backup:\n' + text + '\nSent from my iPhone').add.length, 3);
  let q = false; A.equal(n.S.readBackup(text.replace(/"/g, () => (q = !q) ? '“' : '”').replace(/ /g, '\u00A0')).add.length, 3); A.ok(t);
});
test('a backup that was cut off gives back every whole workout in it', async () => {
  const { text } = await full(), n = await open(browser(), database()), r = n.S.readBackup(text.slice(0, text.indexOf('"meta/settings"') + 30)); A.equal(r.cut, true); A.equal(r.add.length, 2); n.S.applyBackup(r); A.equal(reps(n.S.get(P)), '8|');
  const old = JSON.stringify(JSON.parse(text), null, 1), r2 = (await open(browser(), database())).S.readBackup(old.slice(0, old.indexOf('"meta/settings"') + 30)); A.deepEqual([r2.cut, r2.add.length], [true, 2], 'also from an older, longer backup file');
  A.throws(() => n.S.readBackup(text.slice(0, 90)), /damaged/); A.throws(() => n.S.readBackup('hello'), /not a backup/); A.throws(() => n.S.readBackup('{"a":1}'), /not a backup/); A.throws(() => n.S.readBackup(JSON.stringify({ app: 'training', format: 2, docs: {} })), /newer version/);
});
test('damaged and impossible items in a backup are left out, the rest comes in', async () => {
  const { text } = await full(), n = await open(browser(), database()), b = JSON.parse(text), w = (id, f) => { b.docs['sessions/' + id] = workout(id); f(b.docs['sessions/' + id]); };
  w('2026-12-01-x', d => { d.entries[0].sets = [{ kg: 60, reps: 5 }]; }); w('2026-12-02-x', d => { d.entries[0] = null; }); w('2026-12-03-x', d => { d.date = 'soon'; }); b.docs['meta/easier'] = { from: 12 }; b.docs['other/x'] = {}; b.docs['sessions/no'] = null;
  const r = n.S.readBackup(JSON.stringify(b)); A.equal(r.add.length, 3); A.equal(r.bad.length, 6);
});
test('a workout without targets is still a workout', async () => {
  const d = { ...workout(), v: 1, updatedAt: at() }; d.entries[0] = { ex: 'goblet-squat', target: null, sets: [{ kg: 14, reps: 8, at: at() }] }; d.entries[1] = { ex: 'db-bench-press', sets: [] };
  const t = await open(browser(), database({ [P]: d })); A.equal(t.S.damaged.length, 0); A.deepEqual(copy(t.S.get(P).entries[0].target.sets), [{ kg: 14, reps: 8 }]);
});
test('a backup from the first version, without the newer fields, comes in and is upgraded', async () => {
  const n = await open(browser(), database()), d = { id: 'old', type: 'lift', workout: 'A', mode: 'full', status: 'done', date: '2026-10-05', startedAt: '2026-10-05T18:00:00Z', entries: [{ ex: 'goblet-squat', sets: [{ kg: 20, reps: 10 }] }, { ex: 'gone-exercise', sets: [{ kg: 10, reps: 9 }] }] };
  const r = n.S.readBackup(JSON.stringify({ app: 'training', format: 1, docs: { 'sessions/old': d } })); A.equal(r.add.length, 1); n.S.applyBackup(r); A.equal(n.S.get('sessions/old').entries[0].target.sets.length, 1);
});
test('a save that never gets an answer does not block the next one', { timeout: 25000 }, async () => {
  const db = database(), t = await open(browser(), db); t.S.put('meta/settings', { sound: 1 }); await later(400); db.hang = true; t.S.put(P, workout()); await later(400); log(t, 8); db.hang = false; await later(500); A.equal(db.docs[P], undefined);
  await later(18500); A.equal(reps(db.docs[P]), '8|');
});
