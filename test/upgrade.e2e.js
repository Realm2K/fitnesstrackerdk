// node test/upgrade.e2e.js <folder with the version that is installed now>, for example: git worktree add /tmp/old <commit>
// Old installed version writes files and localStorage, then the new version opens on top of both, and on the files alone
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), A = require('assert/strict');
let root = path.resolve(process.argv[2]); const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': M[path.extname(f)] || 'text/plain', 'cache-control': 'no-store' }); r.end(b); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), files = {}, calls = [];
  const open = async (when, state) => { const { defaultBrowserType, ...d } = devices['iPhone 13'], c = await b.newContext({ ...d, storageState: state }); await c.route(/googleapis|gstatic/, r => r.abort());
    await c.exposeFunction('__app', t => { const m = JSON.parse(t); calls.push(m); let r = true; if (m.name === 'save') files[m.path] = m.text; if (m.name === 'load') r = Object.entries(files).filter(([k]) => k.startsWith(m.collection + '/')).map(([k, v]) => [k.slice(m.collection.length + 1), v]); if (m.name === 'alerts' || m.name === 'ask') r = 'on'; if (m.name === 'opened') r = ''; return JSON.stringify(r); });
    await c.addInitScript(() => { window.webkit = { messageHandlers: { app: { postMessage: async m => JSON.parse(await window.__app(JSON.stringify(m))) } } }; });
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => { console.log('PAGE ERROR', e.message); process.exitCode = 1; }); await p.clock.install({ time: new Date(when) }); await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForSelector('h1,.big'); await p.clock.runFor(1500); await p.waitForTimeout(150); return { c, p }; };
  const act = (p, a, x = '') => p.click(`[data-act="${a}"]${x}`), run = async (p, n) => { for (let i = 0; i < n && !(await p.$('.dock [data-act=finish]')); i++) { await p.clock.fastForward(30000); if (await p.$('.rate')) await p.click('.rate [data-v=good]'); else await act(p, 'log'); await p.clock.runFor(500); } };
  // old: two finished workouts, a plan edit, a changed setting, pain, then a workout left half done
  for (const [d, m] of [['2026-12-23', 'full'], ['2026-12-24', 'short']]) { const { c, p } = await open(d + 'T18:00:00'); await act(p, 'start', `[data-mode=${m}]`); await act(p, 'warm'); await run(p, 40); await p.click('.dock [data-act=finish]'); await p.clock.runFor(1500); await p.waitForTimeout(150); await c.close(); }
  let { c, p } = await open('2026-12-28T17:30:00'); await p.click('nav [data-tab=settings]'); await act(p, 'num', '[data-k=restLong][data-n="15"]'); if (await p.$('[data-act=remind-at]')) await act(p, 'remind-at', '[data-n="15"]'); else await p.fill('[data-time=remindAt]', '17:15'); await p.click('nav [data-tab=today]');
  await act(p, 'start', '[data-mode=full]'); await act(p, 'warm'); await act(p, 'ask-pain'); await p.click('.panel [data-act]:not([data-act=close]) >> nth=0').catch(() => {}); await p.clock.runFor(700); if (await p.$('.panel [data-act=close]')) await act(p, 'close'); await run(p, 4); await p.clock.runFor(1500); await p.waitForTimeout(150);
  const state = await c.storageState(); await c.close(); const before = JSON.parse(JSON.stringify(files)); console.log('old files', Object.keys(before).join(' '));
  root = path.join(__dirname, '..');
  const sets = t => { const d = JSON.parse(t); return JSON.stringify([d.id, d.status, d.date, d.startedAt, d.endedAt, (d.entries || []).map(e => [e.ex, e.rating, e.sets])]); };
  for (const [name, st] of [['files and page memory', state], ['files only', undefined]]) {
    for (const k in files) delete files[k]; Object.assign(files, before); ({ c, p } = await open('2026-12-28T17:50:00', st));
    A.ok(await p.$('[data-act=log], .rate')); // an hour or less after the last set the app opens the workout itself
    for (const k of Object.keys(before)) { A.ok(files[k], k); if (k.startsWith('sessions/')) A.equal(sets(files[k]), sets(before[k])); }
    A.equal(JSON.parse(files['meta/settings']).restLong, JSON.parse(before['meta/settings']).restLong); A.equal(JSON.parse(files['meta/settings']).remindAt, 17 * 60 + 15);
    const n = JSON.parse(before[Object.keys(before).filter(k => k.startsWith('sessions/')).pop()]).entries.flatMap(e => e.sets).length;
    await run(p, 40); await p.click('.dock [data-act=finish]'); await p.clock.runFor(1500); await p.waitForTimeout(150); A.match(await p.textContent('#app'), /3 of 16/);
    for (const t of ['plan', 'library', 'history', 'settings', 'today']) { await p.click(`nav [data-tab=${t}]`); await p.waitForTimeout(80); }
    for (const k of Object.keys(before).filter(k => k.startsWith('sessions/')).slice(0, 2)) A.equal(sets(files[k]), sets(before[k])); console.log('ok ', name, 'kept', n, 'sets of the open workout and both finished ones'); await c.close();
  }
  await b.close(); srv.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
