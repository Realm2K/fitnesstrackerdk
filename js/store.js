// Saved data. Every document is kept twice: in this browser (instantly) and in the page's private database.
// In the iPhone app that database is one file per document (js/phone.js).
//   sessions/<id>  one per workout, with its sets      meta/settings  only the numbers you changed
//   meta/plan      only if you edited the plan          archive/<id>   copies made before an import or a repair
// Promises this file keeps: nothing is ever erased (removing sets deletedAt), unknown fields are kept,
// a document missing in one place is copied back from the other, and the newest copy of a document wins.
// If two copies of a workout were both changed (two tabs, two phones, no internet), the sets of both are kept.
// The database is never written before it has been read, so an old copy can't replace a newer one unseen.
const Store = (() => {
  const PRE = 'training/v1/', VERSION = 1, COLLECTIONS = ['sessions', 'meta'];
  const app = typeof Phone !== 'undefined' && Phone.on, SOON = app ? 0 : 300; // the app may be closed a moment after a set
  const docs = new Map(), dirty = new Set(), busy = new Set(), subs = new Set(), read = new Set(), blind = new Set();
  const missed = new Set(), damaged = new Map(); // missed: this browser refused to store it. damaged: can't be used, kept as it is
  let db = null, blocked = false, loaded = false, timer = null, wait = 2000, dbDead = false, started = false, tried = false, pulling = null;
  const clone = o => JSON.parse(JSON.stringify(o));
  const emit = () => subs.forEach(f => f());
  const after = (a, b) => (a.updatedAt || '') > (b.updatedAt || '');
  // A call that never answers must not hold up saving
  const within = (p, ms) => new Promise((ok, no) => { const t = setTimeout(no, ms, new Error('no answer')); Promise.resolve(p).then(ok, no).finally(() => clearTimeout(t)); });

  // ---- this browser's copy ----
  function lsSet(p, v) {
    const go = () => { localStorage.setItem(PRE + p, v); missed.delete(p); return true; };
    try { return go(); } catch { /* full: archive copies that are safe in the database can go from here */ }
    try { for (const k of Object.keys(localStorage)) if (k.startsWith(PRE + 'archive/') && read.size && !dirty.has(k.slice(PRE.length))) localStorage.removeItem(k); return go(); } catch { missed.add(p); return false; }
  }
  const lsGet = p => { try { return ready(p, JSON.parse(localStorage.getItem(PRE + p))); } catch { return null; } };
  const saveDirty = () => { lsSet('_dirty', JSON.stringify([...dirty])); missed.delete('_dirty'); };

  // ---- reading old, newer and damaged documents ----
  // Upgrades old documents when they are read. Add a step here when the format changes; never edit an old one.
  const UPGRADES = [
    d => { if (Array.isArray(d.entries)) for (const e of d.entries) { e.sets = e.sets || []; e.target = e.target || { sets: e.sets.map(s => ({ kg: s.kg, reps: s.reps })), kind: 'old', reason: '' }; } },
  ];
  // A set list without targets is still a workout: the sets themselves stand in
  function targets(d) { if (Array.isArray(d.entries)) for (const e of d.entries) if (!e.target || !Array.isArray(e.target.sets)) e.target = { kind: 'old', reason: '', ...e.target, sets: e.sets.map(s => ({ kg: s.kg, reps: s.reps })) }; return d; }
  function upgrade(d) { const o = clone(d); for (let v = o.v || 0; v < VERSION; v++) UPGRADES[v](o); if ((o.v || 0) < VERSION) o.v = VERSION; return targets(o); }
  const isDate = t => typeof t === 'string' && /^\d{4}-\d\d-\d\d$/.test(t), isSet = s => !!s && Number.isFinite(s.kg) && Number.isFinite(s.reps);
  // Can the screens show this without falling over? One broken document must never hide the others.
  function usable(p, d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
    if (d.updatedAt != null && (typeof d.updatedAt !== 'string' || isNaN(Date.parse(d.updatedAt)))) return false;
    if (p === 'meta/plan') return Engine.validPlan(d);
    if (p === 'meta/planlog') return d.list == null || Array.isArray(d.list);
    if (p === 'meta/easier') return [d.from, d.no].every(t => t == null || isDate(t));
    if (!p.startsWith('sessions/')) return true;
    return p === 'sessions/' + d.id && isDate(d.date) && typeof d.startedAt === 'string' && Array.isArray(d.entries)
      && (d.type !== 'run' || (Number.isFinite(d.km) && Number.isFinite(d.min)))
      && d.entries.every(e => e && typeof e.ex === 'string' && Array.isArray(e.sets) && e.sets.every(isSet) && e.target && Array.isArray(e.target.sets) && e.target.sets.every(isSet));
  }
  const ready = (p, raw) => { try { const d = upgrade(raw); return usable(p, d) ? d : null; } catch { return null; } };
  // Before a damaged document is written over, what was there goes to the archive
  function keepDamaged(p) {
    if (!damaged.has(p)) return;
    const doc = damaged.get(p); damaged.delete(p);
    put(`archive/${new Date().toISOString().replace(/[:.]/g, '-')}-damaged-${p.replace('/', '-')}`, { from: p, doc });
  }

  // The newer copy, plus the sets only the older one has. A set you deleted is listed in "gone" and stays deleted.
  // Copies written before "gone" existed can't tell a deleted set from a missing one, so there the newer copy simply wins.
  function merge(win, lose) {
    if (!Array.isArray(win.gone) || !Array.isArray(win.entries) || !Array.isArray(lose.entries)) return { doc: win, more: false };
    const have = new Set([...win.gone, ...win.entries.flatMap(e => e.sets.map(s => s.at))]), doc = clone(win); let more = false;
    for (const e of lose.entries) {
      const extra = e.sets.filter(s => s.at && !have.has(s.at)); if (!extra.length) continue;
      more = true;
      const to = doc.entries.find(x => x.ex === e.ex);
      if (!to) { doc.entries.push({ ...clone(e), sets: clone(extra), cut: true, noRate: true, skipped: false }); continue; }
      to.sets.push(...clone(extra)); to.skipped = false; to.rating = to.rating || e.rating || null;
      if (to.sets.every(s => s.at)) to.sets.sort((a, b) => a.at < b.at ? -1 : 1);
    }
    if (more) doc.gone = [...new Set([...win.gone, ...(lose.gone || [])])].filter(at => !doc.entries.some(e => e.sets.some(s => s.at === at)));
    return { doc, more };
  }
  // Takes in a copy from somewhere else. Returns true if that place now has less than we do.
  function take(p, r) {
    const l = docs.get(p);
    if (!l) { docs.set(p, r); return false; }
    let [win, lose] = after(r, l) ? [r, l] : [l, r];
    // Changed here before the saved copy could be read: keep what only the saved copy has
    if (blind.delete(p) && win === l && p.startsWith('meta/')) { docs.set(p, { ...r, ...l }); return true; }
    const m = merge(win, lose);
    if (m.more) { m.doc.updatedAt = stamp(win); docs.set(p, m.doc); return true; }
    docs.set(p, win); return win === l && after(l, r);
  }
  // Now, but always later than the copy it replaces, also if the phone's clock was set back
  function stamp(old) { const t = new Date().toISOString(); return old && old.updatedAt >= t ? new Date(Date.parse(old.updatedAt) + 1).toISOString() : t; }

  function readLocal() {
    try {
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(PRE)) continue;
        const p = k.slice(PRE.length); if (p.startsWith('_')) continue;
        const text = localStorage.getItem(k); let raw; try { raw = JSON.parse(text); } catch { raw = text; }
        const d = ready(p, raw); if (d) docs.set(p, d); else damaged.set(p, raw);
      }
      try { for (const p of JSON.parse(localStorage.getItem(PRE + '_dirty') || '[]')) if (docs.has(p)) dirty.add(p); } catch { /* worked out again when the database is read */ }
      localStorage.setItem(PRE + '_probe', '{}'); localStorage.removeItem(PRE + '_probe');
    } catch { blocked = true; }
  }

  function put(path, doc) {
    keepDamaged(path);
    // Another tab may have saved since we last looked
    const prev = docs.get(path), other = prev && lsGet(path); if (other && after(other, prev)) take(path, other);
    const old = docs.get(path); let d = clone(doc);
    d.v = Math.max(VERSION, d.v || 0, (old && old.v) || 0);
    if (path.startsWith('sessions/')) {
      const ats = x => ((x && x.entries) || []).flatMap(e => e.sets.map(s => s.at)), now = new Set(ats(d));
      d.gone = [...new Set([...(d.gone || []), ...((old && old.gone) || []), ...ats(prev)])].filter(at => at && !now.has(at));
      if (old !== prev) d = merge(d, old).doc;
    }
    d.updatedAt = stamp(old);
    if (!prev && !known(path)) blind.add(path);
    docs.set(path, d); lsSet(path, JSON.stringify(d));
    dirty.add(path); saveDirty(); SOON ? schedule(SOON) : flush(); emit();
    return d;
  }
  function schedule(ms) { if (!db) return; clearTimeout(timer); timer = setTimeout(flush, ms); }
  const known = p => read.has(p.split('/')[0]) || !COLLECTIONS.includes(p.split('/')[0]);

  async function flush() {
    if (!db) return;
    let failed = false;
    if (![...dirty].every(known)) { await pull(); failed = ![...dirty].every(known); }
    await Promise.all([...dirty].filter(p => known(p) && !busy.has(p)).map(async p => {
      const d = docs.get(p); busy.add(p);
      try { await within(db.doc(p).set(clone(d)), 15000); dbDead = false; if (docs.get(p).updatedAt === d.updatedAt) dirty.delete(p); }
      catch (e) { failed = true; if (e && ['revoked', 'not_granted', 'capability_disabled'].includes(e.code)) dbDead = true; }
      finally { busy.delete(p); }
    }));
    for (const p of missed) if (docs.has(p)) lsSet(p, JSON.stringify(docs.get(p)));
    saveDirty(); emit();
    wait = failed ? Math.min(wait * 2, 60000) : 2000;
    if (dirty.size) schedule(failed ? wait : Math.max(SOON, 100));
  }

  const pull = () => pulling = pulling || pullNow().finally(() => { pulling = null; });
  async function pullNow() {
    if (!db) return false;
    let ok = true;
    for (const c of COLLECTIONS) {
      try {
        const snap = await within(db.collection(c).limit(1000).get(), 20000), seen = new Set(), cached = !!(snap.metadata && snap.metadata.fromCache);
        for (const s of snap.docs) {
          const p = c + '/' + s.id, raw = s.data(), r = ready(p, raw), l = docs.get(p);
          seen.add(p);
          if (!r) { damaged.set(p, clone(raw ?? null)); if (l) { keepDamaged(p); dirty.add(p); } continue; }
          damaged.delete(p);
          if (take(p, r)) dirty.add(p); else dirty.delete(p);
          if (docs.get(p) !== l) lsSet(p, JSON.stringify(docs.get(p)));
        }
        if (cached) ok = false;
        else { read.add(c); for (const p of docs.keys()) if (p.startsWith(c + '/') && !seen.has(p)) dirty.add(p); }
      } catch { ok = false; }
    }
    saveDirty();
    if (ok) loaded = true;
    emit();
    return ok;
  }
  const sync = async () => { const ok = await pull(); if (dirty.size) schedule(0); return ok; };

  async function init() {
    readLocal(); emit();
    if (!app) try { navigator.storage.persist().catch(() => {}); } catch { /* not in this browser */ }
    addEventListener('storage', e => {
      if (!e.key || !e.key.startsWith(PRE) || !e.newValue) return;
      const p = e.key.slice(PRE.length), d = p.startsWith('_') ? null : lsGet(p); if (!d) return;
      if (take(p, d)) { lsSet(p, JSON.stringify(docs.get(p))); dirty.add(p); schedule(SOON); }
      emit();
    });
    let ns = null;
    try { ns = window.claude && window.claude.use ? await window.claude.use('db') : null; } catch { ns = null; }
    db = ns; started = true;
    if (!db) { loaded = tried = true; emit(); return; }
    const again = () => { if (document.visibilityState !== 'hidden') sync(); else if (dirty.size) flush(); };
    document.addEventListener('visibilitychange', again); addEventListener('online', again); addEventListener('pagehide', () => { if (dirty.size) flush(); });
    for (let i = 0; i < 4 && !(await sync()); i++) await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    loaded = tried = true; emit();
  }

  const list = c => [...docs].filter(([p]) => p.startsWith(c + '/')).map(([, d]) => d);
  const unread = () => !!db && tried && !COLLECTIONS.every(c => read.has(c));
  // cloud: safe in both places. phone: in this browser, still copying. local: in this browser only. risk: not stored yet.
  function status() {
    if (!started) return 'phone';
    const alone = !db || dbDead || unread();
    if (blocked ? dirty.size || !db : [...missed].some(p => alone || dirty.has(p))) return 'risk';
    return alone ? 'local' : dirty.size ? 'phone' : 'cloud';
  }

  // ---- backup ----
  const exportAll = () => ({ app: 'training', format: 1, exportedAt: new Date().toISOString(),
    docs: Object.fromEntries([...docs].filter(([p]) => /^(sessions|meta)\//.test(p)).map(([p, d]) => [p, clone(d)])),
    ...(damaged.size ? { damaged: Object.fromEntries(damaged) } : {}) });
  // One document per line: readable, and quick to paste. Thousands of short lines make a text box stand still for a while.
  function exportText() {
    const { docs: all, ...head } = exportAll(), lines = Object.entries(all).map(([p, d]) => JSON.stringify(p) + ': ' + JSON.stringify(d));
    return JSON.stringify(head).slice(0, -1) + ',\n"docs": {\n' + lines.join(',\n') + '\n}}';
  }
  const isNum = (n, a, b) => typeof n === 'number' && n >= a && n <= b, fair = s => isNum(s.kg, 0, 32) && isNum(s.reps, 0, 200);
  const validDoc = (p, d) => /^(sessions|meta)\/[\w.~:@+-]+$/.test(p) && !!d && (!p.startsWith('sessions/') || ((d.type !== 'run' || (isNum(d.km, .1, 200) && isNum(d.min, 1, 1500))) && d.entries.every(e => e.sets.every(fair) && e.target.sets.every(fair))));
  // Notes and mail apps change quotes and spaces, and add text around it. A file that was cut off still holds whole workouts.
  function parse(text) {
    let t = String(text).replace(/^\uFEFF/, '').trim(); const mid = x => x.slice(x.indexOf('{'), x.lastIndexOf('}') + 1), plain = t.replace(/[“”„]/g, '"').replace(/\u00A0/g, ' ');
    for (const x of [t, mid(t), mid(plain)]) try { return { b: JSON.parse(x), cut: false }; } catch { /* try the next */ }
    t = plain;
    if (!/"app"\s*:\s*"training"/.test(t)) return { b: null };
    const found = {}, start = /"((?:sessions|meta)\/[^"\\]+)"\s*:\s*\{/g;
    for (let m; (m = start.exec(t));) {
      let i = start.lastIndex, deep = 1, str = false;
      for (; i < t.length && deep; i++) { const c = t[i]; if (str) { if (c === '\\') i++; else if (c === '"') str = false; } else if (c === '"') str = true; else if (c === '{') deep++; else if (c === '}') deep--; }
      if (deep) continue;
      try { found[m[1]] = JSON.parse(t.slice(start.lastIndex - 1, i)); start.lastIndex = i; } catch { /* this one is damaged, look for the next */ }
    }
    return { b: { app: 'training', format: 1, docs: found }, cut: true };
  }
  function readBackup(text) {
    const { b, cut } = parse(text);
    if (!b || b.app !== 'training' || !b.docs || typeof b.docs !== 'object') throw new Error('That is not a backup file from this app.');
    if (b.format > 1) throw new Error('This backup is from a newer version of the app. Update the app and try again.');
    if (cut && !Object.keys(b.docs).length) throw new Error('This backup is damaged and nothing in it can be read.');
    const add = [], newer = [], same = [], bad = [], ok = {};
    for (const [p, raw] of Object.entries(b.docs)) {
      const d = ready(p, raw), l = docs.get(p);
      if (!validDoc(p, d)) { bad.push(p); continue; }
      ok[p] = d;
      if (!l) add.push(p); else if (after(d, l) || merge(l, d).more) newer.push(p); else same.push(p);
    }
    return { b: { ...b, docs: ok }, add, newer, same, bad, cut };
  }
  // Import only adds or updates. The state from before is kept in the archive first.
  function applyBackup(r) {
    const at = new Date().toISOString().replace(/[:.]/g, '-');
    for (const p of r.newer) put('archive/' + at + '-' + p.replace('/', '-'), { from: p, doc: docs.get(p) });
    for (const p of [...r.add, ...r.newer]) {
      const d = clone(r.b.docs[p]); d.updatedAt = d.updatedAt || new Date().toISOString();
      keepDamaged(p); take(p, d); lsSet(p, JSON.stringify(docs.get(p))); dirty.add(p);
    }
    saveDirty(); schedule(0); emit();
  }
  return { init, put, get: p => docs.get(p), list, status, subscribe: f => subs.add(f), get loaded() { return loaded; }, get hasLocal() { return docs.size > 0; }, get unread() { return unread(); }, get damaged() { return [...damaged.keys()]; }, exportAll, exportText, readBackup, applyBackup, flush, clone };
})();
