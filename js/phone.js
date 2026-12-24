// The iPhone app around this page (ios/App.swift). In a browser Phone.on is false and nothing here does anything.
// The iPhone app keeps every document as a file on the phone, and gives the alerts a web page can't:
// rest over while the phone is locked, the workout on the Lock Screen, and reminders on training days.
const Phone = (() => {
  const app = typeof window !== 'undefined' && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app;
  const on = !!app, call = (name, args = {}) => on ? app.postMessage({ ...args, name }) : Promise.resolve(null);
  let restKey = null, planKey = null, dailyKey = null, liveKey = null, nextKey = null, timer = null, nextTimer = null, alerts = 'unknown';
  if (on) {
    // Store.js uses this exactly like the online copy, so the saved formats are the same everywhere
    const db = {
      doc: path => ({ set: d => call('save', { path, text: JSON.stringify(d) }) }),
      collection: c => ({ limit: () => ({ get: async () => ({ metadata: { fromCache: false }, docs: (await call('load', { collection: c })).flatMap(([id, text]) => { try { const d = JSON.parse(text); return [{ id, data: () => d }]; } catch { return [{ id, data: () => text }]; } }) }) }) }),
    };
    window.claude = { use: async n => n === 'db' ? db : null };
    document.documentElement.classList.add('phone');
  }
  // rest: { at, title, body, sound } or null. Sent at once: the phone may be locked a second later.
  function rest(r) {
    const k = JSON.stringify(r); if (!on || k === restKey) return;
    restKey = k; call('rest', r || {}).catch(() => { restKey = null; });
  }
  // The workout on the Lock Screen and in the Dynamic Island. now: { id, name, title, line, done, total, from, to } or null.
  // The phone runs the countdown between from and to by itself, also while the app sleeps.
  function live(now) {
    const k = JSON.stringify(now); if (!on || k === liveKey) return;
    liveKey = k; call('live', { now }).catch(() => { liveKey = null; });
  }
  // A copy the Files app can show, also if this page ever fails to open. One file a month, replaced after each workout.
  const backup = (month, all) => call('backup', { month, text: JSON.stringify(all) }).catch(() => {});
  // list: [{ id, at: [year, month, day, hour, minute], title, body }]. Replaces every reminder set before.
  function reminders(list) {
    const k = JSON.stringify(list); if (!on || k === planKey) return;
    clearTimeout(timer); timer = setTimeout(() => { planKey = k; call('reminders', { list }).catch(() => { planKey = null; }); }, 400);
  }
  // list: [{ id, at: [hour, minute], title, body }]. The phone repeats these every day by itself.
  function daily(list) {
    const k = JSON.stringify(list); if (!on || k === dailyKey) return;
    dailyKey = k; call('daily', { list }).catch(() => { dailyKey = null; });
  }
  // What the Home Screen widget shows. list() gives [{ from: day it starts to be right, when, title, line, done }].
  // It waits for a quiet moment, so it never slows down logging a set. Leaving the app doesn't wait.
  function next(list) {
    const send = () => { const text = JSON.stringify(list()); if (text === nextKey) return; nextKey = text; call('next', { text }).catch(() => { nextKey = null; }); };
    if (!on) return;
    clearTimeout(nextTimer); if (document.hidden) send(); else nextTimer = setTimeout(send, 600);
  }
  // A light tap in the hand. A browser on the iPhone can't do this.
  const buzz = kind => { if (on) call('buzz', { kind }).catch(() => {}); };
  const check = async () => { if (on) alerts = await call('alerts').catch(() => alerts); return alerts; };
  const ask = async () => { if (on) alerts = await call('ask').catch(() => alerts); return alerts; };
  return { on, call, rest, live, backup, reminders, daily, next, buzz, check, ask, get alerts() { return alerts; } };
})();
