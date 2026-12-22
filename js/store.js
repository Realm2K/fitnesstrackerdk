// Saved data. Every document is kept twice: on this phone (instantly) and in the page's private database.
//   sessions/<id>  one per workout, with its sets      meta/settings  only the numbers you changed
//   meta/plan      only if you edited the plan          archive/<id>   copies made before an import or upgrade
// Promises this file keeps: nothing is ever erased (removing sets deletedAt), unknown fields are kept,
// the newest copy of a document wins, and a document missing in one place is copied back from the other.
const Store = (() => {
  const PRE = 'training/v1/', VERSION = 1;
  const docs = new Map(), dirty = new Set(), busy = new Set(), subs = new Set();
  let db = null, lsOk = true, loaded = false, timer = null, wait = 2000, dbDead = false, started = false;
  const clone = o => JSON.parse(JSON.stringify(o));
  const emit = () => subs.forEach(f => f());

  function lsSet(k, v) { try { localStorage.setItem(PRE + k, v); return true; } catch { lsOk = false; return false; } }
  const saveDirty = () => lsSet('_dirty', JSON.stringify([...dirty]));

  // Upgrades old documents when they are read. Add a step here when the format changes; never edit an old one.
  const UPGRADES = [
    d => { if (Array.isArray(d.entries)) for (const e of d.entries) { e.sets = e.sets || []; e.target = e.target || { sets: e.sets.map(s => ({ kg: s.kg, reps: s.reps })), kind: 'old', reason: '' }; } },
  ];
  function upgrade(d) { const o = clone(d); for (let v = o.v || 0; v < VERSION; v++) UPGRADES[v](o); if ((o.v || 0) < VERSION) o.v = VERSION; return o; }

  function readLocal() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k.startsWith(PRE) || k === PRE + '_dirty') continue;
        try { docs.set(k.slice(PRE.length), upgrade(JSON.parse(localStorage.getItem(k)))); } catch { /* leave the damaged copy where it is */ }
      }
      for (const p of JSON.parse(localStorage.getItem(PRE + '_dirty') || '[]')) if (docs.has(p)) dirty.add(p);
      lsSet('_probe', '{}'); localStorage.removeItem(PRE + '_probe'); docs.delete('_probe');
    } catch { lsOk = false; }
  }

  function put(path, doc) {
    const old = docs.get(path), d = clone(doc);
    let t = new Date().toISOString();
    if (old && old.updatedAt >= t) t = new Date(Date.parse(old.updatedAt) + 1).toISOString();
    d.updatedAt = t; d.v = VERSION;
    docs.set(path, d); lsSet(path, JSON.stringify(d));
    dirty.add(path); saveDirty(); schedule(300); emit();
    return d;
  }
  function schedule(ms) { if (!db) return; clearTimeout(timer); timer = setTimeout(flush, ms); }

  async function flush() {
    if (!db) return;
    let failed = false;
    await Promise.all([...dirty].filter(p => !busy.has(p)).map(async p => {
      const d = docs.get(p); busy.add(p);
      try { await db.doc(p).set(clone(d)); if (docs.get(p).updatedAt === d.updatedAt) dirty.delete(p); }
      catch (e) { failed = true; if (e && ['revoked', 'not_granted', 'capability_disabled'].includes(e.code)) dbDead = true; }
      finally { busy.delete(p); }
    }));
    saveDirty(); emit();
    wait = failed ? Math.min(wait * 2, 60000) : 2000;
    if (dirty.size) schedule(failed ? wait : 300);
  }

  async function pull() {
    if (!db) return false;
    let ok = true;
    for (const c of ['sessions', 'meta']) {
      try {
        const snap = await db.collection(c).limit(1000).get(), seen = new Set();
        for (const s of snap.docs) {
          const p = c + '/' + s.id, r = upgrade(s.data()), l = docs.get(p);
          seen.add(p);
          if (!l || (r.updatedAt || '') > (l.updatedAt || '')) { docs.set(p, r); lsSet(p, JSON.stringify(r)); dirty.delete(p); }
          else if ((l.updatedAt || '') > (r.updatedAt || '')) dirty.add(p);
        }
        if (snap.metadata && snap.metadata.fromCache) ok = false;
        else for (const p of docs.keys()) if (p.startsWith(c + '/') && !seen.has(p)) dirty.add(p);
      } catch { ok = false; }
    }
    if (dirty.size) schedule(0);
    if (ok) loaded = true;
    emit();
    return ok;
  }

  async function init() {
    readLocal(); emit();
    let ns = null;
    try { ns = window.claude && window.claude.use ? await window.claude.use('db') : null; } catch { ns = null; }
    db = ns; started = true;
    if (!db) { loaded = true; emit(); return; }
    for (let i = 0; i < 4 && !(await pull()); i++) await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    loaded = true; emit();
    const again = () => { if (document.visibilityState !== 'hidden') pull(); };
    document.addEventListener('visibilitychange', again); addEventListener('online', again);
  }

  const list = c => [...docs].filter(([p]) => p.startsWith(c + '/')).map(([, d]) => d);
  // cloud: safe in both places. phone: on this phone, still copying. local: this phone only. risk: not stored yet.
  const status = () => !started ? 'phone' : !lsOk && (dirty.size || !db) ? 'risk' : !db || dbDead ? 'local' : dirty.size ? 'phone' : 'cloud';

  // ---- backup ----
  const exportAll = () => ({ app: 'training', format: 1, exportedAt: new Date().toISOString(),
    docs: Object.fromEntries([...docs].filter(([p]) => /^(sessions|meta)\//.test(p)).map(([p, d]) => [p, clone(d)])) });
  const isNum = (n, a, b) => typeof n === 'number' && n >= a && n <= b;
  function validDoc(p, d) {
    if (!/^(sessions|meta)\/[\w.~:@+-]+$/.test(p) || !d || typeof d !== 'object' || Array.isArray(d)) return false;
    if (d.updatedAt != null && isNaN(Date.parse(d.updatedAt))) return false;
    if (p.startsWith('meta/')) return p === 'meta/settings' ? Object.entries(d).every(([k, v]) => ['updatedAt', 'v'].includes(k) || typeof v === 'number') : p !== 'meta/plan' || Engine.validPlan(d);
    return typeof d.id === 'string' && p === 'sessions/' + d.id && /^\d{4}-\d\d-\d\d$/.test(d.date) && typeof d.startedAt === 'string' && Array.isArray(d.entries)
      && (d.type !== 'run' || (isNum(d.km, .1, 200) && isNum(d.min, 1, 1500)))
      && d.entries.every(e => e && typeof e.ex === 'string' && Array.isArray(e.sets) && e.sets.every(s => s && isNum(s.kg, 0, 32) && isNum(s.reps, 0, 200))
        && (e.target == null || (Array.isArray(e.target.sets) && e.target.sets.length > 0 && e.target.sets.every(s => s && isNum(s.kg, 0, 32) && isNum(s.reps, 0, 200)))));
  }
  function readBackup(text) {
    let b; try { b = JSON.parse(text); } catch { throw new Error('That is not a backup file from this app.'); }
    if (!b || b.app !== 'training' || !b.docs || typeof b.docs !== 'object') throw new Error('That is not a backup file from this app.');
    if (b.format > 1) throw new Error('This backup is from a newer version of the app. Reload the app and try again.');
    const add = [], newer = [], same = [], bad = [];
    for (const [p, d] of Object.entries(b.docs)) {
      if (!validDoc(p, d)) { bad.push(p); continue; }
      const l = docs.get(p);
      if (!l) add.push(p); else if ((d.updatedAt || '') > (l.updatedAt || '')) newer.push(p); else same.push(p);
    }
    return { b, add, newer, same, bad };
  }
  // Import only adds or updates. The state from before is kept in the archive first.
  function applyBackup(r) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    for (const p of r.newer) put('archive/' + stamp + '-' + p.replace('/', '-'), { from: p, doc: docs.get(p) });
    for (const p of [...r.add, ...r.newer]) {
      const d = upgrade(r.b.docs[p]); d.updatedAt = d.updatedAt || new Date().toISOString();
      docs.set(p, d); lsSet(p, JSON.stringify(d)); dirty.add(p);
    }
    saveDirty(); schedule(0); emit();
  }
  return { init, put, get: p => docs.get(p), list, status, subscribe: f => subs.add(f), get loaded() { return loaded; }, get hasLocal() { return docs.size > 0; }, exportAll, readBackup, applyBackup, flush, clone };
})();
