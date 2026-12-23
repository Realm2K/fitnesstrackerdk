// Drives the real app in an iPhone-size browser with a stand-in for the online copy.
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), A = require('assert/strict');
const root = path.join(__dirname, '..'), shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }); r.end(b); }); });
const cloud = {}; let online = true;
const mock = () => { window.claude = { use: async n => n !== 'db' || window.__nodb ? null : {
  doc: p => ({ set: async d => { if (!await window.__set(p, JSON.stringify(d))) throw { code: 'unavailable' }; } }),
  collection: c => ({ limit: () => ({ get: async () => { const r = await window.__list(c); if (!r) throw { code: 'unavailable' }; return { metadata: { fromCache: false }, docs: JSON.parse(r).map(([id, d]) => ({ id, exists: true, data: () => Object.freeze(d) })) }; } }) }) } }; };
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(process.env.NO3D ? { args: ['--disable-3d-apis', '--disable-gpu'] } : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
  const open = async (when, state, init, prep) => {
    const { defaultBrowserType, ...dev } = devices['iPhone 13'], c = await b.newContext({ ...dev, storageState: state });
    await c.route(/googleapis|gstatic/, r => r.abort());
    await c.exposeFunction('__set', (p, d) => online && ((cloud[p] = JSON.parse(d)), true));
    await c.exposeFunction('__list', k => online && JSON.stringify(Object.entries(cloud).filter(([p]) => p.startsWith(k + '/')).map(([p, d]) => [p.slice(k.length + 1), d])));
    if (prep) await prep(c); if (init) await c.addInitScript(init); await c.addInitScript(mock);
    const p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date(when) }); await p.goto(url); await p.waitForSelector('h1,.big'); return { c, p };
  };
  const act = (p, a, x = '') => p.click(`[data-act="${a}"]${x}`), sync = async p => { await p.clock.runFor(1500); await p.waitForTimeout(80); };
  const wide = async (p, n) => A.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' is wider than the screen');
  const ok = m => console.log('ok  ' + m);

  const part = process.argv[2] || 'all'; let c, p; // node test/app.e2e.js [flow|safety|plan|extra|phone|more]
  if (part === 'all' || part === 'flow') {
  ({ c, p } = await open('2026-12-23T18:00:00'));
  await p.screenshot({ path: shots + '/1-today.png' }); await wide(p, 'today');
  await act(p, 'start', '[data-mode=full]'); await p.screenshot({ path: shots + '/2-warm.png' }); await act(p, 'warm'); await p.screenshot({ path: shots + '/3-set.png' }); await wide(p, 'set');
  await act(p, 'log'); await sync(p); await p.screenshot({ path: shots + '/4-rest.png' });
  A.equal(Object.values(cloud).find(d => d.entries).entries[0].sets.length, 1); ok('one tap logs a set and it reaches the online copy');
  await act(p, 'kg', '[data-n="1"]'); await act(p, 'reps', '[data-n="1"]');
  await p.reload(); await p.waitForSelector('.big'); await act(p, 'resume');
  A.match(await p.textContent('[data-act=open-kg]'), /^16/); A.match(await p.textContent('[data-act=open-reps]'), /^9/); A.ok(await p.$('#rest')); ok('closing mid-set keeps the logged set, the half-chosen numbers and the rest timer');
  await p.clock.fastForward(95000); A.match(await p.textContent('#time'), /Next set/); await p.screenshot({ path: shots + '/5-over.png' });
  online = false; await act(p, 'log'); await sync(p); await p.evaluate(() => 0);
  const state = await c.storageState(); await c.close();
  ({ c, p } = await open('2026-12-23T18:06:00', state)); await act(p, 'resume'); A.equal(await p.locator('.chip.done').count(), 2); ok('no internet: set survives a full close');
  online = true; await p.clock.fastForward(60000); await sync(p); A.equal(Object.values(cloud).find(d => d.entries).entries[0].sets.length, 2); ok('it catches up online by itself');
  A.match(await p.textContent('[data-act=open-kg]'), /^16/); await p.clock.runFor(1000); await act(p, 'log'); await p.waitForSelector('.rate'); await p.screenshot({ path: shots + '/6-rate.png' }); await act(p, 'rate', '[data-v=good]');
  await p.clock.runFor(1000); // double tap
  await p.evaluate(() => { const x = document.querySelector('[data-act=log]'); x.click(); document.querySelector('[data-act=log]').click(); }); A.equal(await p.locator('.chip.done').count(), 1); ok('a double tap logs one set');
  await act(p, 'edit-set'); await p.screenshot({ path: shots + '/7-edit.png' }); for (let i = 0; i < 4; i++) await act(p, 'ereps', '[data-n="1"]'); await act(p, 'save-set'); A.match(await p.textContent('.chip.done'), /× 12/);
  for (let i = 0; i < 40 && !(await p.$('.dock [data-act=finish]')); i++) { await p.clock.fastForward(30000); if (await p.$('.rate')) await p.click('.rate [data-v=good]'); else await act(p, 'log'); }
  await p.click('.dock [data-act=finish]'); await sync(p); await p.screenshot({ path: shots + '/8-finish.png' }); A.match(await p.textContent('#app'), /1 of 16/); A.match(await p.textContent('#app'), /Workout B, Saturday 26 December/); ok('a whole workout finishes, and B is planned for Saturday');
  const st1 = await c.storageState(); await c.close();

  // short version
  ({ c, p } = await open('2026-12-26T10:00:00', st1)); await act(p, 'start', '[data-mode=short]'); await act(p, 'warm');
  for (let i = 0; i < 40 && !(await p.$('.dock [data-act=finish]')); i++) { await p.clock.fastForward(30000); if (await p.$('.rate')) await p.click('.rate [data-v=good]'); else await act(p, 'log'); }
  await p.click('.dock [data-act=finish]'); await sync(p); A.match(await p.textContent('#app'), /count in full[^]*6 sets/); A.match(await p.textContent('#app'), /2 of 16/); A.match(await p.textContent('#app'), /1-week streak/); ok('short version is 6 sets, counts in full and completes the week');
  await act(p, 'tab', '[data-tab=today]').catch(() => {}); await p.click('nav [data-tab=today]'); await p.screenshot({ path: shots + '/9-next.png', fullPage: true }); A.match(await p.textContent('#app'), /1 more rep than last time/);
  await p.click('nav [data-tab=history]'); await p.screenshot({ path: shots + '/10-history.png' }); await p.click('.log'); await act(p, 'remove'); A.equal(await p.locator('.log').count(), 1); await p.click('details summary'); await act(p, 'restore'); A.equal(await p.locator('.log').count(), 2); ok('a removed workout can be brought back');
  await p.click('nav [data-tab=settings]'); await p.screenshot({ path: shots + '/11-settings.png', fullPage: true }); await wide(p, 'settings'); await act(p, 'num', '[data-k=restLong][data-n="15"]'); await act(p, 'numbers'); await wide(p, 'numbers'); await act(p, 'num', '[data-k=ceilHeavy][data-n="1"]'); A.match(await p.textContent('#app'), /16 kg and up−13\+/); await act(p, 'num', '[data-k=ceilHeavy][data-n="-1"]'); await p.click('nav [data-tab=settings]'); await act(p, 'export'); await p.waitForTimeout(50); await p.clock.runFor(3500); const backup = await p.inputValue('#backup'); await sync(p);
  const st2 = await c.storageState(); await c.close();

  // cleared phone, online copy intact
  ({ c, p } = await open('2026-12-27T10:00:00')); A.match(await p.textContent('#app'), /2 of 16/); ok('a wiped or new phone gets everything back from the online copy'); await c.close();
  // online copy lost, phone intact
  for (const k in cloud) delete cloud[k]; ({ c, p } = await open('2026-12-27T10:00:00', st2)); await sync(p); A.equal(Object.keys(cloud).filter(k => k.startsWith('sessions/')).length, 2); ok('a lost online copy is refilled from the phone'); await c.close();
  // both lost, import
  for (const k in cloud) delete cloud[k]; ({ c, p } = await open('2026-12-27T10:00:00')); await p.click('nav [data-tab=settings]'); await act(p, 'import');
  await p.fill('#paste', '{"hello":1}'); await act(p, 'read-paste'); A.match(await p.textContent('.panel'), /not a backup/); 
  const evil = JSON.parse(backup); evil.docs['sessions/bad'] = { id: 'bad', date: 'x' }; await p.fill('#paste', JSON.stringify(evil)); await act(p, 'read-paste'); A.match(await p.textContent('.panel'), /1 are damaged/); await act(p, 'do-import'); await sync(p); await p.click('nav [data-tab=today]'); A.match(await p.textContent('#app'), /2 of 16/); A.equal(cloud['meta/settings'].restLong, 105); ok('export and import bring everything back, and damaged items are left out'); await c.close();

  }
  if (part === 'all' || part === 'safety') {
  // a future version with old and unknown data
  for (const k in cloud) delete cloud[k];
  cloud['sessions/old'] = { id: 'old', type: 'lift', workout: 'A', mode: 'full', status: 'done', date: '2026-10-05', startedAt: '2026-10-05T18:00:00Z', endedAt: '2026-10-05T18:40:00Z', updatedAt: '2026-10-05T18:40:00Z', mystery: { keep: 'me' }, entries: [{ ex: 'goblet-squat', sets: [{ kg: 20, reps: 10 }, { kg: 20, reps: 10 }, { kg: 20, reps: 10 }] }, { ex: 'an-exercise-that-is-gone', sets: [{ kg: 10, reps: 9 }] }] };
  ({ c, p } = await open('2026-12-23T18:00:00')); A.match(await p.textContent('#app'), /Good to see you/); await act(p, 'pick', '[data-key=A]'); A.match(await p.textContent('#app'), /16 kg, 2 × 10/); await p.screenshot({ path: shots + '/12-comeback.png' });
  await p.click('nav [data-tab=history]'); await p.click('.log'); await act(p, 'edit-set'); await act(p, 'save-set'); await sync(p); A.equal(cloud['sessions/old'].mystery.keep, 'me'); A.equal(cloud['sessions/old'].v, 1); ok('old-format and unknown data is upgraded without losing anything'); await c.close();

  // library, swaps and pain
  for (const k in cloud) delete cloud[k];
  ({ c, p } = await open('2026-12-23T18:00:00')); await p.click('nav [data-tab=library]'); await p.screenshot({ path: shots + '/13-library.png' }); await wide(p, 'library'); A.equal(await p.locator('.card').count(), 36);
  await p.click('.card >> nth=0'); const look = () => p.evaluate(() => { const c = document.querySelector('.stage canvas'); return c ? Figure.state().shown : [...document.querySelectorAll('.stage img')].map(x => x.style.opacity).join(); }), moves = async (n, f) => { const a = await look(); await f(); for (let i = 0; i < 12; i++) { await p.clock.runFor(200); if (await look() !== a) return; } A.fail(n); }; await p.clock.runFor(300);
  if (process.env.NO3D) A.equal(await p.locator('.stage canvas').count(), 0); else { A.ok(await p.$('.stage .live.on canvas')); await act(p, 'fig', '[data-v="1"]'); await p.clock.runFor(200); await moves('drag turns the figure', async () => { const r = await (await p.$('.stage .live')).boundingBox(); await p.mouse.move(r.x + 80, r.y + 90); await p.mouse.down(); await p.mouse.move(r.x + 200, r.y + 95); await p.mouse.up(); }); await act(p, 'fig', '[data-v=move]'); }
  await moves('the figure moves', async () => {}); await p.screenshot({ path: shots + '/14-exercise.png', fullPage: true }); await wide(p, 'exercise'); ok('the figure moves');
  await act(p, 'ask-swap-plan'); await p.screenshot({ path: shots + '/15-swap.png' }); await p.click('.panel .card >> nth=2'); await act(p, 'swap-always'); await p.click('nav [data-tab=today]'); A.match(await p.textContent('.lifts'), /Dumbbell squat/); A.doesNotMatch(await p.textContent('.lifts'), /Goblet/); ok('a swap in the plan sticks');
  await act(p, 'start', '[data-mode=full]'); await act(p, 'warm'); await p.screenshot({ path: shots + '/16-set.png' }); await act(p, 'log'); await p.clock.runFor(1000); await act(p, 'ask-swap'); await p.click('.panel .card >> nth=0'); await act(p, 'swap-today'); A.match(await p.textContent('h1'), /Goblet|split/i); A.match(await p.textContent('.lift'), /Set 1 of 2/); await sync(p);
  A.equal(cloud['meta/plan'].workouts.A.items[0].ex, 'db-squat'); A.equal(Object.values(cloud).find(d => d.entries).entries[0].sets.length, 1); ok('swap just today keeps the logged set and leaves the plan alone');
  await act(p, 'show', '.how'); await p.screenshot({ path: shots + '/17-how.png' }); await p.click('.dock [data-act=back]'); await act(p, 'ask-pain'); await p.screenshot({ path: shots + '/18-pain.png' }); await act(p, 'pain-go'); A.ok(await p.$('[data-act=fine]')); await sync(p); A.equal(Object.values(cloud['meta/pain']).filter(x => x && x.on).length, 1);
  await act(p, 'fine'); A.ok(await p.$('[data-act=ask-pain]')); await act(p, 'ask-pain'); await act(p, 'pain-skip'); A.match(await p.textContent('h1'), /bench press/i); ok('pain is remembered, can be cleared, and skipping moves on'); await c.close();
  for (const k in cloud) delete cloud[k];

  // opened on Tuesday, trained on Wednesday
  ({ c, p } = await open('2026-12-22T19:00:00')); await act(p, 'start', '[data-mode=full]'); await sync(p); await c.close();
  ({ c, p } = await open('2026-12-23T18:00:00')); await act(p, 'resume'); await act(p, 'warm'); await act(p, 'log'); await sync(p); A.equal(Object.values(cloud).find(d => d.entries).date, '2026-12-23'); ok('a workout opened early is dated the day you lift'); await c.close();
  for (const k in cloud) delete cloud[k];

  // storage blocked and no online copy
  ({ c, p } = await open('2026-12-23T18:00:00', undefined, () => { window.__nodb = true; Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); })); A.match(await p.textContent('#app'), /Not saved/); ok('blocked storage is said out loud'); await c.close();
  for (const w of [320, 375, 430]) { ({ c, p } = await open('2026-12-23T18:00:00')); for (const k in cloud) delete cloud[k]; await p.setViewportSize({ width: w, height: 640 }); await wide(p, 'today ' + w); await act(p, 'start', '[data-mode=full]'); await act(p, 'warm'); await act(p, 'log'); await wide(p, 'set ' + w); if (w > 320) A.ok(await p.evaluate(() => [...document.querySelectorAll('.dial')].pop().getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top), 'reps are hidden behind the timer at ' + w); if (w !== 430) await p.screenshot({ path: shots + `/w${w}.png` }); await c.close(); for (const k in cloud) delete cloud[k]; }
  }
  if (part === 'all' || part === 'plan') {
  // four made-up weeks, two sessions each, getting stronger
  const lift = (date, workout, rows) => { cloud['sessions/' + date] = { v: 1, id: date, type: 'lift', workout, mode: 'full', status: 'done', date, startedAt: date + 'T17:00:00Z', endedAt: date + 'T17:41:00Z', updatedAt: date + 'T17:41:00Z', entries: rows.map(([ex, kg, reps]) => ({ ex, rating: 'good', target: { kind: 'reps', reason: '', sets: [1, 2, 3].map(() => ({ kg, reps })) }, sets: [1, 2, 3].map(() => ({ kg, reps, at: date + 'T17:20:00Z' })) })) }; };
  for (const k in cloud) delete cloud[k];
  ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'].forEach((d, i) => lift(d, 'A', [['goblet-squat', 14 + 2 * (i > 2), i > 2 ? 9 : 10 + i], ['db-bench-press', 12, 8 + i], ['one-arm-row', 14, 9 + i], ['romanian-deadlift', 16, 8 + i], ['lateral-raise', 4, 10 + i]]));
  ['2026-11-26', '2026-12-03', '2026-12-10', '2026-12-17'].forEach((d, i) => lift(d, 'B', [['bulgarian-split-squat', 6, 8 + i], ['seated-shoulder-press', 10, 8 + i]]));
  const before = JSON.stringify(Object.entries(cloud)), text = () => p.textContent('#app');
  ({ c, p } = await open('2026-12-21T18:00:00')); await sync(p); await p.screenshot({ path: shots + '/20-today.png', fullPage: true }); await wide(p, 'today with history');
  A.match(await text(), /Last week[^]*2 sessions, 15|Last week[^]*2 sessions/); A.match(await text(), /Up from/); ok('last week is summed up on Monday');
  await p.click('nav [data-tab=plan]'); await p.screenshot({ path: shots + '/21-plan.png', fullPage: true }); await wide(p, 'plan'); A.match(await text(), /Monday 21 December/);
  await act(p, 'ask-move', '[data-key=A]'); await p.screenshot({ path: shots + '/22-move.png' }); A.doesNotMatch(await p.textContent('.panel'), /Tuesday|Friday/); await act(p, 'move', '[data-to="2026-12-23"]'); await sync(p); A.match(await text(), /Wednesday 23 December, moved by you/); A.equal(cloud['meta/moves'].A.to, '2026-12-23');
  await p.click('nav [data-tab=today]'); A.match(await text(), /Wednesday 23 December, moved by you/); ok('a session can be moved, never to a Tuesday or Friday');
  await p.click('nav [data-tab=plan]'); await act(p, 'sets', '[data-key=A][data-i="0"][data-n="1"]'); await act(p, 'ask-item', '[data-key=A][data-i="4"]'); await p.screenshot({ path: shots + '/23-item.png' }); await act(p, 'item', '[data-do=up]'); await sync(p);
  A.deepEqual(cloud['meta/plan'].workouts.A.items.slice(3).map(x => x.ex), ['lateral-raise', 'romanian-deadlift']); A.equal(cloud['meta/plan'].workouts.A.items[0].sets, 4);
  await act(p, 'ask-add', '[data-key=A]'); await p.screenshot({ path: shots + '/24-add.png' }); await p.locator('[data-act=add]').first().click(); await act(p, 'ask-item', '[data-key=A][data-i="2"]'); await act(p, 'item', '[data-do=remove]');
  await act(p, 'ask-item', '[data-key=A][data-i="1"]'); await act(p, 'item', '[data-do=swap]'); await p.locator('[data-act=swap-to]').first().click(); await act(p, 'swap-always'); await sync(p);
  const it = cloud['meta/plan'].workouts.A.items; A.equal(it.length, 5); A.ok(!it.some(x => ['one-arm-row', 'db-bench-press'].includes(x.ex)));
  await act(p, 'ask-day', '[data-key=B]'); await p.screenshot({ path: shots + '/25-day.png' }); await act(p, 'day', '[data-n="5"]'); await sync(p); A.equal(cloud['meta/plan'].workouts.B.day, 5); ok('sets, order, add, remove, swap and day can all be edited');
  await act(p, 'undo-plan'); await sync(p); A.equal(cloud['meta/plan'].workouts.B.day, 3); await act(p, 'first-plan'); await sync(p); A.equal(cloud['meta/plan'].workouts.A.items[1].ex, 'db-bench-press'); ok('undo and the starting plan work');
  await act(p, 'gen'); await act(p, 'gen-set', '[data-k=day][data-v="5"]'); await p.locator('[data-k=focus]').first().click(); await act(p, 'gen-set', '[data-v="30"]'); await p.screenshot({ path: shots + '/26-gen.png', fullPage: true }); await wide(p, 'generator'); await act(p, 'gen-use'); await sync(p); A.match(await text(), /Coming upWorkout A/); await p.screenshot({ path: shots + '/27-newplan.png', fullPage: true }); await act(p, 'undo-plan'); ok('a new plan can be built, used and undone');
  await p.click('nav [data-tab=today]'); await act(p, 'start', '[data-mode=mid]'); await p.screenshot({ path: shots + '/28-midwarm.png' }); A.match(await text(), /8 easy reps with 8 kg/); await act(p, 'warm'); await act(p, 'log'); await sync(p); A.equal(Object.values(cloud).find(d => d.status === 'active').mode, 'mid'); ok('the 30-minute version starts with its own warm-up');
  await act(p, 'show', '.how'); A.equal(await p.locator('.chart').count(), 0); await p.click('.dock [data-act=back]'); await c.close();
  for (const k in cloud) if (cloud[k].status === 'active') delete cloud[k];
  ({ c, p } = await open('2026-12-21T18:00:00')); await sync(p); await p.click('nav [data-tab=library]'); await act(p, 'show', '[data-ex=goblet-squat]'); await p.locator('.chart').scrollIntoViewIfNeeded(); await p.screenshot({ path: shots + '/29-graph.png' }); await p.screenshot({ path: shots + '/30-graph-full.png', fullPage: true }); await wide(p, 'graph');
  A.equal(await p.locator('.chart circle').count(), 4); await p.locator('.chart rect').first().click(); A.match(await text(), /23 Nov: 14 kg × 10/); ok('the graph shows every session and answers a tap');
  const after = Object.entries(cloud).filter(([k]) => k.startsWith('sessions/')); A.equal(JSON.stringify(after), before); ok('none of this touched the history'); await c.close();
  for (const k in cloud) delete cloud[k];
  }
  if (part === 'all' || part === 'extra') {
  for (const k in cloud) delete cloud[k];
  const text = () => p.textContent('#app'), mk = (date, workout, rows) => { cloud['sessions/' + date] = { v: 1, id: date, type: 'lift', workout, name: 'Workout ' + workout, mode: 'full', status: 'done', date, startedAt: date + 'T17:00:00Z', endedAt: date + 'T17:41:00Z', updatedAt: date + 'T17:41:00Z', entries: rows.map(([ex, kg, reps, min]) => ({ ex, rating: 'good', target: { kind: 'reps', reason: '', sets: [1, 2, 3].map(() => ({ kg, reps: min, min })) }, sets: [1, 2, 3].map(() => ({ kg, reps })) })) }; };
  ['2026-11-30', '2026-12-07', '2026-12-14'].forEach((d, i) => mk(d, 'A', ['goblet-squat', 'db-bench-press', 'one-arm-row', 'romanian-deadlift', 'lateral-raise'].map((x, j) => [x, j < 4 ? 14 : 4, j < 3 ? 11 - 2 * i : 10 + i, 10])));
  ['2026-12-03', '2026-12-10', '2026-12-17'].forEach((d, i) => mk(d, 'B', [['bulgarian-split-squat', 6, 8 + i, 8], ['seated-shoulder-press', 8, 8 + i, 8], ['two-arm-row', 12, 8 + i, 8]]));
  // easier week
  ({ c, p } = await open('2026-12-21T18:00:00')); await sync(p); A.match(await text(), /3 exercises went down two sessions in a row/); await p.screenshot({ path: shots + '/40-easier.png' });
  await act(p, 'easier-yes'); await sync(p); A.match(await text(), /Easier week until Sunday/); A.match(await text(), /14 kg, 2 × 5/); A.equal(cloud['meta/easier'].from, '2026-12-21'); await p.screenshot({ path: shots + '/41-easier-on.png', fullPage: true }); await act(p, 'easier-end'); await sync(p); A.doesNotMatch(await text(), /Easier week/); ok('an easier week is offered, can be taken and can be ended');
  // muscles
  await p.click('nav [data-tab=history]'); await act(p, 'muscles'); await wide(p, 'muscles'); A.match(await text(), /Muscles last week[^]*Little work in the last two weeks: back of the shoulders, calves\./); A.match(await text(), /estimate/); for (let i = 0; i < 40 && !process.env.NO3D && !(await p.$('.map.on canvas')); i++) { await p.waitForTimeout(100); await p.clock.runFor(100); } if (!process.env.NO3D) A.ok(await p.$('.map.on canvas'), 'muscle map in 3D'); await p.screenshot({ path: shots + '/42-muscles.png', fullPage: true }); await p.locator('.note [data-act=show]').first().click(); await p.screenshot({ path: shots + '/43-calf.png' }); await act(p, 'back'); A.match(await p.textContent('h1'), /Muscles/); ok('the muscle map shows this week and points out what is missing');
  // runs
  await p.click('nav [data-tab=today]'); await act(p, 'run'); await act(p, 'run-save'); A.match(await text(), /Fill in the distance/); await p.fill('[data-run=km]', '4,2'); await p.locator('[data-run=min]').pressSequentially('28:30'); await sync(p); A.equal(await p.inputValue('[data-run=min]'), '28:30'); await act(p, 'run-felt', '[data-v=good]'); await p.screenshot({ path: shots + '/44-run.png' }); await wide(p, 'run'); await act(p, 'run-save'); await sync(p);
  const r = Object.values(cloud).find(d => d.type === 'run'); A.deepEqual([r.km, r.min, r.felt], [4.2, 28.5, 'good']); A.match(await text(), /1 run, 4.2 km/); A.match(await text(), /6 of 16/); ok('a run is logged with a comma or a colon, and stays out of the 16');
  await p.click('nav [data-tab=history]'); await p.screenshot({ path: shots + '/45-history.png' }); await act(p, 'run-edit'); await p.fill('[data-run=km]', '5'); await act(p, 'run-save'); await sync(p); A.equal(Object.values(cloud).filter(d => d.type === 'run').length, 1); A.equal(cloud['sessions/' + r.id].km, 5); await act(p, 'run-edit'); await act(p, 'remove'); A.equal(await p.locator('[data-act=run-edit]').count(), 0); await p.click('details summary'); await act(p, 'restore'); A.equal(await p.locator('[data-act=run-edit]').count(), 1); ok('a run can be corrected, removed and brought back');
  // no-weight exercise: into the plan, then trained
  await p.click('nav [data-tab=plan]'); await act(p, 'ask-item', '[data-key=A][data-i="1"]'); await act(p, 'item', '[data-do=swap]'); await act(p, 'swap-all'); await p.screenshot({ path: shots + '/46-swap-all.png' }); await act(p, 'swap-to', '[data-ex=push-up]'); await act(p, 'swap-always'); await act(p, 'ask-item', '[data-key=A][data-i="1"]'); await act(p, 'item', '[data-do=up]');
  await p.click('nav [data-tab=today]'); A.match(await text(), /Push-up2 × 8/); await act(p, 'start', '[data-mode=short]'); A.match(await text(), /Push-up: 5 easy reps/); await act(p, 'warm'); A.equal(await p.locator('.dial').count(), 1); A.doesNotMatch(await p.textContent('.dock'), /Check the locks/); await p.screenshot({ path: shots + '/47-pushup.png' }); await act(p, 'log'); await sync(p); await act(p, 'edit-set'); A.equal(await p.locator('.panel .dial').count(), 1); await act(p, 'save-set'); await sync(p);
  A.deepEqual(Object.values(cloud).find(d => d.status === 'active').entries[0].sets.map(x => [x.kg, x.reps]), [[0, 8]]); A.doesNotMatch(await text(), /\b0 kg|\b0 ×/); ok('push-ups are logged with reps only');
  await act(p, 'leave'); await p.click('nav [data-tab=settings]'); await p.screenshot({ path: shots + '/48-settings.png', fullPage: true }); await act(p, 'export'); await p.waitForTimeout(50); await p.clock.runFor(3500); const bk = await p.inputValue('#backup'); await c.close();
  for (const k in cloud) delete cloud[k]; ({ c, p } = await open('2026-12-21T19:00:00')); await p.click('nav [data-tab=settings]'); await act(p, 'import'); const bad = JSON.parse(bk); bad.docs['sessions/badrun'] = { ...bad.docs['sessions/' + r.id], id: 'badrun', km: 'five' }; await p.fill('#paste', JSON.stringify(bad)); await act(p, 'read-paste'); A.match(await p.textContent('.panel'), /1 are damaged/); await act(p, 'do-import'); await sync(p); A.equal(cloud['sessions/' + r.id].km, 5); A.ok(cloud['meta/easier']); ok('runs and easier weeks travel with the backup'); await c.close();
  // the sixteenth session, and the one after it
  for (const k in cloud) delete cloud[k]; for (let i = 0; i < 15; i++) mk(new Date(Date.UTC(2026, 10, 2 + i * 3)).toISOString().slice(0, 10), i % 2 ? 'B' : 'A', [['goblet-squat', 14, 8, 8]]);
  for (const [day, head, bar] of [['2026-12-21', 'The rack is full.', /16 of 16 sessions/], ['2026-12-24', 'Session done.', /Round 2: 1 of 16/]]) {
    ({ c, p } = await open(day + 'T18:00:00')); await sync(p); await act(p, 'start', '[data-mode=short]'); await act(p, 'warm'); for (let i = 0; i < 40 && !(await p.$('.dock [data-act=finish]')); i++) { await p.clock.fastForward(30000); if (await p.$('.rate')) await p.click('.rate [data-v=good]'); else await act(p, 'log'); }
    await p.click('.dock [data-act=finish]'); await sync(p); A.equal(await p.textContent('h1'), head); A.match(await text(), bar); await p.clock.runFor(2000); await p.waitForTimeout(1600); await p.screenshot({ path: shots + `/49-${day}.png` }); await wide(p, 'finish'); await c.close();
  } ok('session 16 fills the rack, and session 17 starts a new colour');
  for (const k in cloud) delete cloud[k];
  }
  if (part === 'all' || part === 'phone') {
  // The iPhone app, with a stand-in for ios/App.swift: files on the phone, and every call written down
  const files = {}, calls = [], last = n => calls.filter(x => x.name === n).pop(); let perm = 'undecided', from = '';
  const shell = () => { window.webkit = { messageHandlers: { app: { postMessage: async m => JSON.parse(await window.__app(JSON.stringify(m))) } } }; };
  const app = async (when, state) => { const x = await open(when, state, shell, async c => c.exposeFunction('__app', t => { const m = JSON.parse(t); calls.push(m); let r = true;
    if (m.name === 'save') files[m.path] = m.text; if (m.name === 'load') r = Object.entries(files).filter(([k]) => k.startsWith(m.collection + '/')).map(([k, v]) => [k.slice(m.collection.length + 1), v]);
    if (m.name === 'ask') perm = 'on'; if (m.name === 'alerts' || m.name === 'ask') r = perm; if (m.name === 'opened') { r = from; from = ''; } return JSON.stringify(r); })); await sync(x.p); return x; };
  const text = () => p.textContent('#app');
  ({ c, p } = await app('2026-12-28T12:00:00')); A.match(await text(), /Allow alerts/); A.match(await text(), /Import a backup/); await p.screenshot({ path: shots + '/50-phone.png' });
  let l = last('reminders').list; A.deepEqual(l.slice(0, 3).map(x => x.at), [[2026, 12, 28, 17, 0], [2026, 12, 31, 17, 0], [2027, 1, 4, 17, 0]]); A.equal(l[0].title, 'Workout A today'); ok('reminders are set for the planned days without opening the app again');
  const w = () => JSON.parse(last('next').text), says = x => [x.from, x.when, x.title];
  A.deepEqual(w().slice(0, 4).map(says), [['2026-12-28', 'Today', 'Workout A'], ['2026-12-29', 'Tomorrow', 'Workout A'], ['2026-12-30', 'Fits today', 'Workout A'], ['2026-12-31', 'Today', 'Workout A']]); A.match(w()[0].line, /^5 exercises, about \d+ min$/); A.equal(w().pop().when, 'Whenever you like'); A.doesNotMatch(last('next').text, /miss|late|ago|only|behind|overdue/i); ok('the widget knows what to say for four weeks, and never mentions a missed day');
  await act(p, 'start', '[data-mode=full]'); await sync(p); A.equal(perm, 'on'); A.ok(last('awake').on); A.equal(last('reminders').list[0].at[2], 31); A.deepEqual([last('live').now.title, last('live').now.line, last('live').now.to], ['Warm-up', 'Then goblet squat', undefined]); ok('starting asks for alerts once, keeps the screen on, and drops the reminder for today');
  A.deepEqual(says(w()[0]), ['2026-12-28', 'Still open', 'Workout A']);
  await act(p, 'warm'); const t0 = await p.evaluate(() => Date.now()); await act(p, 'log'); await p.waitForTimeout(50); let r = last('rest'); A.ok(Math.abs(r.at * 1000 - t0 - 90000) < 3000); A.equal(r.title, 'Rest is over'); A.match(r.body, /^Goblet squat, set 2: 14 kg × 8$/); A.equal(r.sound, true); ok('the rest alert is set the moment a set is logged, and names the next set');
  let v = last('live').now; A.deepEqual([v.name, v.title, v.line, v.done], ['Workout A', 'Goblet squat', 'Set 2 of 3: 14 kg × 8', 1]); A.ok(v.total > 10); A.equal(v.to, r.at); A.ok(Math.abs(v.to - v.from - 90) < .01);
  await act(p, 'kg', '[data-n="1"]'); await p.waitForTimeout(50); A.equal(last('live').now.line, 'Set 2 of 3: 16 kg × 8'); await act(p, 'kg', '[data-n="-1"]'); ok('the Lock Screen gets the same rest and set, also after a change of weight');
  await act(p, 'rest', '[data-n="15"]'); await p.waitForTimeout(50); A.ok(Math.abs(last('rest').at - r.at - 15) < .01); A.equal(last('live').now.to, last('rest').at); await act(p, 'rest-skip'); await p.waitForTimeout(50); A.equal(last('live').now.to, undefined); A.equal(last('rest').at, undefined); ok('+15 moves the alert, Skip removes it');
  await p.clock.runFor(1000); await act(p, 'log'); const n = calls.filter(x => x.name === 'beep').length; await p.clock.runFor(91000); A.equal(calls.filter(x => x.name === 'beep').length, n + 1); A.match(await p.textContent('#time'), /Next set/); ok('with the app open it beeps once');
  await p.clock.runFor(1000); await act(p, 'log'); await sync(p); from = 'rest'; perm = 'off'; await c.close();
  // phone restarted: only the files are left, and the rest alert was tapped
  ({ c, p } = await app('2026-12-28T12:10:00')); A.ok(await p.$('.chip.done')); A.equal(last('live').now.done, 3); ok('after a restart everything comes back from the files, and tapping the alert opens the workout');
  await p.click('[data-act=leave]'); from = 'rest'; await p.evaluate(() => dispatchEvent(new Event('phone-opened'))); await p.waitForTimeout(80); A.ok(await p.$('.chip.done')); ok('tapping the workout on the Lock Screen opens it, also when the app was already open');
  await c.close(); ({ c, p } = await app('2026-12-28T16:00:00')); A.equal(last('live').now, null); ok('a workout left open for hours leaves the Lock Screen'); await act(p, 'resume');
  await act(p, 'ask-finish'); await act(p, 'finish'); await sync(p); A.equal(last('awake').on, false); A.equal(last('rest').at, undefined); A.equal(last('live').now, null); A.equal(last('backup').month, '2026-12'); A.equal(Object.keys(JSON.parse(last('backup').text).docs).filter(k => k.startsWith('sessions/')).length, 1); A.deepEqual([last('reminders').list[0].at[2], last('reminders').list[0].title], [31, 'Workout B today']); ok('finishing clears the alert, lets the screen sleep and plans the next reminder');
  A.deepEqual([...says(w()[0]), w()[0].line, w()[0].done], ['2026-12-28', 'Done for today', 'Workout B', 'Next, on Thursday', true]); A.deepEqual(says(w()[1]), ['2026-12-29', 'Thursday', 'Workout B']); A.equal(w().find(x => x.line === 'Starts lighter than last time').from, '2027-01-11'); ok('the widget says done for today, then the next one, and after two weeks no day at all');
  await p.click('nav [data-tab=settings]'); A.match(await text(), /Alerts are turned off/); A.match(await text(), /saved on this phone only/); A.doesNotMatch(await text(), /Siri|online copy|web page/); await wide(p, 'phone settings'); await p.screenshot({ path: shots + '/51-phone-settings.png', fullPage: true });
  await act(p, 'remind-at', '[data-n="15"]'); await sync(p); A.deepEqual(last('reminders').list[0].at.slice(3), [17, 15]); await act(p, 'remind'); await sync(p); A.deepEqual(last('reminders').list, []); ok('the time can be changed and reminders can be turned off');
  from = 'next'; await p.evaluate(() => dispatchEvent(new Event('phone-opened'))); await p.waitForTimeout(80); A.match(await text(), /Done for today/); ok('tapping the widget opens Today, wherever the app was'); await p.click('nav [data-tab=settings]');
  await act(p, 'export'); await sync(p); A.ok(last('share'), JSON.stringify(calls.slice(-4)).slice(0, 600)); A.equal(Object.keys(JSON.parse(last('share').text).docs).filter(k => k.startsWith('sessions/')).length, 1); ok('a backup goes to the share sheet'); await c.close();
  }
  if (part === 'all' || part === 'more') {
  // js/extra.js: weeks off, Not today, notes, records, warm-up sets, month, standing still, a forgotten workout
  for (const k in cloud) delete cloud[k];
  const text = () => p.textContent('#app'), done = (date, workout, rows) => { cloud['sessions/' + date] = { v: 1, id: date, type: 'lift', workout, name: 'Workout ' + workout, mode: 'full', status: 'done', date, startedAt: date + 'T17:00:00Z', endedAt: date + 'T17:41:00Z', updatedAt: date + 'T17:41:00Z', entries: rows.map(([ex, kg, reps]) => ({ ex, rating: 'good', target: { sets: [1, 2, 3].map(() => ({ kg, reps })), kind: 'same', reason: '' }, sets: [1, 2, 3].map(() => ({ kg, reps, at: date + 'T17:20:00Z' })) })) }; };
  // six weeks, the fifth one empty, lateral raise never moves
  ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-14'].forEach((d, i) => done(d, 'A', [['goblet-squat', 22 + 2 * (i > 2), 9 + i % 3], ['db-bench-press', 16, 6 + i], ['one-arm-row', 16, 7 + i], ['romanian-deadlift', 20, 7 + i], ['lateral-raise', 6, 12]]));
  ['2026-11-12', '2026-11-19', '2026-11-26', '2026-12-03', '2026-12-17'].forEach((d, i) => done(d, 'B', [['bulgarian-split-squat', 8, 8 + i], ['seated-shoulder-press', 10, 8 + i], ['two-arm-row', 16, 8 + i], ['lateral-raise', 6, 12]]));
  const had = JSON.stringify(Object.entries(cloud));
  ({ c, p } = await open('2026-12-14T08:00:00', undefined, undefined, async () => { for (const k of ['2026-12-14', '2026-12-17']) { cloud['kept/' + k] = cloud['sessions/' + k]; delete cloud['sessions/' + k]; } })); await sync(p);
  A.match(await text(), /Your 4-week streak goes on/); await p.screenshot({ path: shots + '/60-weekoff.png' }); ok('an empty week uses a saved week off and the streak goes on'); await c.close();
  for (const k of ['2026-12-14', '2026-12-17']) { cloud['sessions/' + k] = cloud['kept/' + k]; delete cloud['kept/' + k]; }
  ({ c, p } = await open('2026-12-21T18:00:00')); await sync(p); await p.screenshot({ path: shots + '/61-today.png', fullPage: true }); await wide(p, 'today'); A.match(await text(), /Lateral raise has stood still for 4 sessions/);
  await act(p, 'stuck-swap'); A.match(await p.textContent('.panel'), /Same muscles as lateral raise/); await act(p, 'close'); A.doesNotMatch(await text(), /stood still/); await p.click('nav [data-tab=history]'); await act(p, 'month'); A.match(await text(), /stood still/); await act(p, 'stuck-keep'); await sync(p); A.doesNotMatch(await text(), /stood still/); await p.click('nav [data-tab=today]'); A.equal(cloud['meta/seen'].stuck['lateral-raise'], '2026-12-21'); ok('an exercise that stands still is pointed out once, with swaps');
  await act(p, 'later'); await p.waitForTimeout(400); await p.screenshot({ path: shots + '/62-later.png' }); A.doesNotMatch(await p.textContent('.panel'), /Tuesday|Friday|21 December/); A.match(await p.textContent('.panel'), /Short version now/); await act(p, 'move', '[data-to="2026-12-23"]'); await sync(p); A.match(await text(), /Wednesday 23 December, moved by you/); A.equal(await p.locator('[data-act=later]').count(), 0); ok('Not today offers the short version and other days, never Tuesday or Friday');
  // month
  await p.click('nav [data-tab=history]'); await act(p, 'month'); await p.screenshot({ path: shots + '/63-month.png', fullPage: true }); await wide(p, 'month'); A.match(await text(), /December[^]*3 sessions/); A.match(await text(), /% stronger/); A.doesNotMatch(await text(), /less|fewer|missed/i); A.equal(await p.locator('.cal .on').count(), 3); A.equal(await p.locator('.cal .full').count(), 2);
  await act(p, 'month', '[data-m="2026-11"]'); A.match(await text(), /November[^]*7 sessions/); await p.screenshot({ path: shots + '/64-november.png', fullPage: true }); A.equal(await p.locator('[data-act=month]').count(), 1); await sync(p); A.equal(cloud['meta/seen'].month, '2026-11'); A.ok(cloud['meta/seen'].stuck); ok('the month page shows the days, the totals and what got stronger, and never what is missing');
  // train: note, light set, record
  await p.click('nav [data-tab=today]'); await act(p, 'start', '[data-mode=full]'); A.match(await text(), /8 easy reps with 12 kg, then 4 with 18 kg/); await act(p, 'warm');
  await act(p, 'note'); await p.fill('#note', 'Bench on notch 3 <b>"wide"</b> feet'); await sync(p); A.match(await p.inputValue('#note'), /notch 3/); await p.screenshot({ path: shots + '/65-note.png' }); await act(p, 'note-save'); await sync(p); A.equal(await p.textContent('.own'), 'Bench on notch 3 <b>"wide"</b> feet'); await p.screenshot({ path: shots + '/66-set.png' });
  A.ok(await p.evaluate(() => [...document.querySelectorAll('.dial')].pop().getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top), 'a note pushes the reps behind the button');
  await act(p, 'log'); A.match(await p.textContent('#toast'), /New record: 24 kg × 11/); await p.screenshot({ path: shots + '/67-record.png' }); await p.clock.runFor(4000); await act(p, 'log'); A.equal(await p.getAttribute('#toast', 'class'), ''); await p.clock.runFor(1000); await act(p, 'log'); await act(p, 'rate', '[data-v=good]'); ok('a note stays with the exercise, and a record is said the moment it is logged');
  await act(p, 'note'); await p.fill('#note', 'Bench flat'); await act(p, 'note-save'); A.ok(await p.evaluate(() => [...document.querySelectorAll('.dial')].pop().getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top), 'a note and a light set push the reps behind the button');
  A.match(await p.textContent('h1'), /bench press/i); A.match(await text(), /Light set first: 6 easy reps with 8 kg\. Don't log it/); await p.screenshot({ path: shots + '/68-light.png' }); await p.clock.runFor(1000); await act(p, 'log'); A.doesNotMatch(await text(), /Light set first/); ok('a heavy lift for cold muscles gets one light set, with a weight that exists');
  await act(p, 'ask-finish'); await act(p, 'finish'); await sync(p); await p.screenshot({ path: shots + '/69-finish.png', fullPage: true }); await act(p, 'later'); A.doesNotMatch(await p.textContent('.panel'), /Short version now/); await act(p, 'close');
  // forgotten workout, then the 16th
  await p.click('nav [data-tab=history]'); await p.screenshot({ path: shots + '/70-history.png' }); const n = await p.locator('.log').count(); await act(p, 'forgot'); await act(p, 'forgot-key', '[data-key=B]'); await p.screenshot({ path: shots + '/71-forgot.png' }); A.equal(await p.locator('[data-day="2026-12-14"]').count(), 0); await act(p, 'forgot-day', '[data-day="2026-12-10"]'); await sync(p); A.match(await text(), /Added afterwards/); await p.screenshot({ path: shots + '/72-added.png' }); await wide(p, 'added');
  const f = Object.values(cloud).find(d => d.later); A.equal(f.date, '2026-12-10'); A.equal(f.status, 'done'); await act(p, 'edit-set', '>> nth=0'); await act(p, 'ereps', '[data-n="1"]'); await act(p, 'save-set'); await p.click('nav [data-tab=history]'); A.equal(await p.locator('.log').count(), n + 1); ok('a forgotten workout can be added on its day and corrected');
  await p.click('nav [data-tab=settings]'); await act(p, 'export'); await p.waitForTimeout(50); await p.clock.runFor(3500); const bk = await p.inputValue('#backup'); A.ok(JSON.parse(bk).docs['meta/notes']); await c.close();
  A.equal(JSON.stringify(JSON.parse(had).map(([k]) => [k, cloud[k]])), had); ok('none of this touched the saved workouts');
  // Saturday extra, after both workouts of the week
  done('2026-12-24', 'B', [['bulgarian-split-squat', 8, 12]]); ({ c, p } = await open('2026-12-26T10:00:00')); await sync(p); A.match(await text(), /Saturday is a free extra/); await p.locator('[data-act=extra]').scrollIntoViewIfNeeded(); await p.screenshot({ path: shots + '/73-saturday.png' }); const was = (await text()).match(/Planned for [^]*?December/)[0];
  await act(p, 'extra'); await act(p, 'warm'); await p.screenshot({ path: shots + '/74-extra.png' }); await act(p, 'ask-swap'); await p.click('.panel .card >> nth=0'); A.equal(await p.locator('[data-act=swap-always]').count(), 0); await act(p, 'swap-today');
  for (let i = 0; i < 20 && !(await p.$('.dock [data-act=finish]')); i++) { await p.clock.fastForward(30000); if (await p.$('.rate')) await p.click('.rate [data-v=good]'); else await act(p, 'log'); }
  await p.click('.dock [data-act=finish]'); await sync(p); A.match(await text(), /14 of 16/); await p.click('nav [data-tab=today]'); A.match(await text(), /Workout A/); A.match(await text(), /Monday 28 December/); A.doesNotMatch(await text(), /Extra workout, /); await p.click('nav [data-tab=history]'); A.match(await text(), /Extra workout/); await act(p, 'month'); await act(p, 'tab', '[data-tab=history]'); ok('a Saturday extra trains what got the least work, counts, and leaves the plan alone'); await c.close();
  for (const [k, v] of Object.entries(cloud)) if (v.workout === 'extra' || k === 'sessions/2026-12-24') delete cloud[k];
  for (const d of ['2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02']) done(d, 'A', [['goblet-squat', 20, 9]]);
  ({ c, p } = await open('2026-12-24T18:00:00')); await sync(p); A.match(await text(), /16 of 16 sessions/); await act(p, 'start', '[data-mode=short]'); await act(p, 'warm'); for (let i = 0; i < 3; i++) { await act(p, 'log'); await p.clock.runFor(1000); if (await p.$('.rate')) await p.click('.rate [data-v=good]'); } await act(p, 'ask-finish'); await act(p, 'finish'); await sync(p); A.match(await text(), /Round 2: 1 of 16/); await c.close();
  delete cloud['sessions/2026-10-12']; ({ c, p } = await open('2026-12-24T18:00:00', undefined)); await sync(p); A.match(await text(), /16 of 16 sessions/); await c.close(); ok('after 16 sessions round 2 starts and the history stays');
  for (const k in cloud) delete cloud[k]; ({ c, p } = await open('2026-12-24T18:00:00')); await p.click('nav [data-tab=settings]'); await act(p, 'import'); await p.evaluate(b => { document.querySelector('#paste').value = b; }, bk); await act(p, 'read-paste'); await act(p, 'do-import'); await sync(p); A.match(cloud['meta/notes']['goblet-squat'].text, /notch 3/); await c.close(); ok('notes travel with the backup');
  for (const k in cloud) delete cloud[k];
  }
  A.deepEqual(errs, []); ok('no script errors, nothing wider than the screen'); await b.close(); srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
