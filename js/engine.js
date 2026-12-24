// The rules. Pure functions: no screen, no storage, no clock. Dates are local "YYYY-MM-DD" strings.
const Engine = (() => {
  const D = typeof module !== 'undefined' ? require('./data.js') : { LADDER, EXERCISES, DEFAULT_PLAN, DEFAULT_SETTINGS, NEVER };
  const LIBRARY = typeof module !== 'undefined' ? require('./library.js').LIB : LIB;
  const DAY = 864e5, TOP = D.LADDER[D.LADDER.length - 1], LOW = D.LADDER[0];

  // ---- dates ----
  const pad = n => String(n).padStart(2, '0');
  const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ms = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const addDays = (s, n) => new Date(ms(s) + n * DAY).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
  const dow = s => (new Date(ms(s)).getUTCDay() + 6) % 7; // Monday = 0
  const weekStart = s => addDays(s, -dow(s));

  // ---- weights ----
  const roundDown = kg => { let r = LOW; for (const w of D.LADDER) if (w <= kg + 1e-9) r = w; return r; };
  const up = kg => Math.min(TOP, roundDown(kg) + 2);
  const down = kg => Math.max(LOW, roundDown(kg) - 2);
  const ceil = (kg, S) => kg <= 8 ? S.ceilLight : kg <= 14 ? S.ceilMid : S.ceilHeavy;

  // ---- history ----
  const setCount = s => s.entries.reduce((n, e) => n + e.sets.length, 0);
  const isDone = s => s.type === 'lift' && s.status === 'done' && !s.deletedAt;
  const counts = (s, S) => isDone(s) && setCount(s) >= S.minSetsToCount;
  const byTime = (a, b) => (a.date + a.startedAt < b.date + b.startedAt ? -1 : 1);
  const doneSessions = all => all.filter(isDone).sort(byTime);
  const counted = (all, S) => all.filter(s => counts(s, S)).sort(byTime);
  const isBody = ex => (D.EXERCISES[ex] || {}).load === 'body';
  const perfs = (ex, all) => doneSessions(all).flatMap(s => s.entries.filter(e => e.ex === ex && e.sets.length).map(e => ({ ...e, date: s.date, mode: s.mode })));

  // Longest stretch without any training between two dates
  function longestGap(from, today, all, S) {
    const days = [from, ...counted(all, S).map(s => s.date).filter(d => d > from && d < today), today];
    let g = 0;
    for (let i = 1; i < days.length; i++) g = Math.max(g, daysBetween(days[i - 1], days[i]));
    return g;
  }
  function comebackLevel(gap, S) {
    if (gap >= S.comebackDays2) return { pct: S.comebackPct2, gap };
    if (gap >= S.comebackDays1) return { pct: S.comebackPct1, gap };
    return null;
  }
  // Says what really happens: rounding down to a weight you have can be more than the percentage
  function comebackText(cb, from, last, to, fewer) {
    const real = Math.max(...to.map((s, i) => from[i].kg ? 100 - s.kg / from[i].kg * 100 : 0));
    const what = !from.some(s => s.kg) ? `about ${cb.pct}% fewer reps` : to.every((s, i) => s.kg === last[i].kg) ? `the same weight${to.every((s, i) => s.reps < last[i].reps) ? ', fewer reps' : ''}` : `about ${cb.pct}% lighter` + (real > cb.pct + 5 ? `, rounded down to ${kgText(to)}` : '');
    return `After ${cb.gap} days off: ${what}${fewer ? `${what.includes(',') ? ',' : ' and'} one set less` : ''}.`;
  }

  // ---- progression ----
  const sum = a => a.reduce((x, y) => x + y, 0);
  const fit = (sets, n) => Array.from({ length: n }, (_, i) => ({ ...(sets[i] || sets[sets.length - 1]) }));
  const kgText = sets => [...new Set(sets.map(s => s.kg))].sort((a, b) => a - b).join(', ').replace(/, (\d+)$/, ' and $1') + ' kg';

  // A session was "bad" if it was too hard, or total reps fell below the minimum at the suggested weights.
  // Sets that just moved up must also reach their own minimum, because the lighter sets would hide them.
  // Choosing a different weight yourself is never bad.
  function wasBad(p, S = D.DEFAULT_SETTINGS) {
    if (p.pain) return false;
    if (p.rating === 'hard') return true;
    const t = p.target && p.target.sets;
    if (!t || p.sets.length < t.length) return false;
    if (t.some((x, i) => p.sets[i].kg !== x.kg)) return false;
    const hi = Math.max(...t.map(x => x.kg));
    if (t.some(x => x.kg < hi) && t.some((x, i) => x.kg === hi && p.sets[i].reps < Math.min(x.min ?? x.reps, S.afterJumpReps))) return true;
    return sum(p.sets.slice(0, t.length).map(s => s.reps)) < sum(t.map(x => x.min ?? x.reps));
  }
  // One rep less than last time is normal from day to day, but never aim to accept fewer than 6
  const least = (reps, S) => Math.max(1, Math.min(reps, S.afterJumpReps), reps - 1);
  // Why the last session is repeated or eased, in the words you used yourself: "tough" only if you tapped Too hard
  const again = (last, rest) => rest ? 'The same target as before the easier week.' : last.rating === 'hard' ? 'Last time was tough, so the same target again.' : 'A few reps short last time, so the same target again.';
  const twice = (a, b, rest) => `${a.rating === 'hard' && b && b.rating === 'hard' ? 'Two tough sessions' : 'Two sessions short of the target'}${rest ? ' before the easier week' : ' in a row'}`;
  // You kept training, but not this exercise: start where you left it instead of adding more
  const longAgo = (date, today) => `Last done ${Math.round(daysBetween(date, today) / 7)} weeks ago, so the same as then.`;
  // An easier week came after the last normal session
  const rested = (ex, all, last) => perfs(ex, all).some(p => p.date > last.date);
  // Reps to expect at another weight, from the usual strength estimate. Your own body is lifted too, so it counts on both sides.
  const repsAt = (ex, kg, reps, next) => { const own = (D.EXERCISES[ex] || {}).own || 0; return Math.floor(30 * ((kg + own) * (1 + reps / 30) / (next + own) - 1) + 1e-6); };
  // Never fewer than 6, and never so many that the weight after this one is already due
  const between = (reps, kg, S) => Math.max(S.afterJumpReps, Math.min(reps, ceil(kg, S) - 2));
  const afterJump = (ex, kg, reps, next, S) => between(repsAt(ex, kg, reps, next), next, S);
  // Far from your limit: you tapped Easy, or the last set went well past its target without being too hard
  function roomLeft(p, S) {
    if (p.rating === 'hard' || p.pain) return null;
    if (p.rating === 'easy') return { easy: true, max: p.sets.map(s => s.reps + S.leftEasy) };
    const t = p.target && p.target.sets, n = p.sets.length - 1, end = p.sets[n];
    if (!t || t.length !== n + 1 || p.sets.some((s, i) => s.kg !== t[i].kg) || end.reps - t[n].reps < S.spareReps) return null;
    return { easy: false, max: p.sets.map(s => Math.max(s.reps, s.kg === end.kg ? end.reps : 0) + S.leftGood) }; // the sets before it had at least as much left
  }

  // Out of dumbbells: first slower, then a pause where the exercise is hardest, then a harder exercise
  const SLOW = 'Take 3 seconds to lower each rep.', TOPHOLD = ['back', 'side', 'rear', 'biceps', 'calves'], isHold = ex => ex !== 'db-pullover' && (TOPHOLD.includes((LIBRARY[ex] || {}).group) || ['db-hip-thrust', 'glute-bridge', 'triceps-kickback'].includes(ex));
  function harderTip(ex, tip) {
    if (!tip) return SLOW;
    const then = (D.EXERCISES[ex] || {}).then;
    return tip === SLOW || !then ? `${isHold(ex) ? 'Hold 2 seconds at the top' : 'Pause 2 seconds at the bottom'} and keep the slow lowering.` : `Time to swap to ${D.EXERCISES[then].name.toLowerCase()}, which is harder.`;
  }

  // First weight for an exercise you haven't done: if you are clearly stronger or weaker than the standard guess on an
  // exercise for the same muscles, the guess moves along, and stays on the careful side.
  function firstGuess(ex, all, today, S) {
    const start = D.EXERCISES[ex] ? D.EXERCISES[ex].start : 8, group = (LIBRARY[ex] || {}).group;
    const near = Object.keys(LIBRARY).filter(k => k !== ex && LIBRARY[k].group === group && !isBody(k)).map(k => ({ k, p: normal(k, all).filter(p => !p.pain && p.date <= today).pop() }))
      .filter(x => x.p && daysBetween(x.p.date, today) < 2 * S.comebackDays2).sort((a, b) => a.p.date < b.p.date ? 1 : -1)[0];
    if (!near || longestGap(near.p.date, today, all, S) >= S.comebackDays1) return { kg: start };
    const ratio = score(best(near.p)) / (D.EXERCISES[near.k].start * (1 + S.startReps / 30)), kg = roundDown(start * ratio * (ratio > 1 ? S.guessPct / 100 : 1));
    return ratio > 1 ? kg > start ? { kg, from: near.k } : { kg: start } : ratio < .9 && kg < start ? { kg, from: near.k } : { kg: start };
  }

  // Returns { sets: [{kg, reps, min}], kind, reason, tip?, pre? }
  // hold: you reported pain, so nothing goes up. Easier suggestions still come through.
  // S.easyFrom: the day an easier week started, if you said yes to one.
  function suggest(ex, all, today, nSets, S, hold) {
    const t = progress(ex, all, today, nSets, S);
    if (easyOn(today, S) && !['start', 'comeback'].includes(t.kind)) {
      const p = usable(ex, all).pop();
      return { kind: 'easy', sets: fit(p.sets.map(s => ({ kg: s.kg, reps: Math.min(s.reps, Math.max(5, s.reps - 3)), min: 1 })), Math.min(2, nSets)), reason: 'Easier week: same weight, 2 sets, 3 fewer reps.' };
    }
    const last = usable(ex, all).pop(), top = sets => Math.max(...sets.map(s => s.kg));
    if (!hold || !last || (['comeback', 'repeat', 'down'].includes(t.kind) && top(t.sets) <= top(last.sets))) return t;
    const { pre, why, tip } = last.target || {};
    return { kind: 'hold', sets: fit(last.sets.map(s => ({ kg: s.kg, reps: s.reps, min: 1 })), nSets), ...(pre ? { pre } : {}), ...(why ? { why } : {}), ...(tip ? { tip } : {}), reason: 'Nothing goes up here until you say it feels fine again.' };
  }
  const easyOn = (today, S) => !!S.easyFrom && today >= S.easyFrom && daysBetween(S.easyFrom, today) < 7;
  // Sets from an easier week are kept in your history, but the next suggestion starts from the last normal session
  // If you went on lighter after "This hurts", only the lighter sets count for what comes next
  const lightest = p => { if (!p.pain) return p; const kg = Math.min(...p.sets.map(s => s.kg)); return { ...p, sets: p.sets.filter(s => s.kg === kg) }; };
  const usable = (ex, all) => normal(ex, all).map(lightest);
  // What you did before the pain, if you are now lighter than that
  function beforePain(hist) {
    let i = hist.length - 1; const held = p => p.pain || (p.target && p.target.kind === 'hold');
    if (!held(hist[i])) return null;
    const now = Math.max(...hist[i].sets.map(s => s.kg));
    while (i >= 0 && held(hist[i])) i--;
    return i >= 0 && Math.max(...hist[i].sets.map(s => s.kg)) > now ? hist[i].sets.map(s => ({ kg: s.kg, reps: s.reps })) : null;
  }
  const normal = (ex, all) => perfs(ex, all).filter(p => !p.target || p.target.kind !== 'easy');

  // No weight to add, so only the reps move
  function bodyProgress(ex, hist, all, today, nSets, S) {
    const out = (kind, reps, reason, extra) => ({ kind, sets: fit(reps.map(r => ({ kg: 0, ...r })), nSets), reason, ...extra });
    if (!hist.length) { const r = (D.EXERCISES[ex] || {}).start || S.startReps; return out('start', [{ reps: r, min: Math.ceil(r / 2) }], `First time: aim for ${r} good reps. Fewer is fine.`); }
    const last = hist[hist.length - 1], did = last.sets.map(s => s.reps), t = last.target || {}, keep = t.tip ? { tip: t.tip } : {};
    const cb = comebackLevel(longestGap(last.date, today, all, S), S);
    if (cb) {
      const sets = did.map(r => Math.max(1, Math.round(r * (1 - cb.pct / 100)))).map(r => ({ kg: 0, reps: r, min: Math.ceil(r / 2) }));
      return { kind: 'comeback', sets: fit(sets, nSets > 2 ? nSets - 1 : nSets), reason: comebackText(cb, last.sets, last.sets, sets, nSets > 2) };
    }
    if (daysBetween(last.date, today) >= S.comebackDays2) return out('repeat', did.map(r => ({ reps: r, min: Math.ceil(r / 2) })), longAgo(last.date, today), keep);
    const bad = wasBad(last), before = hist[hist.length - 2];
    const rest = rested(ex, all, last);
    if (bad && t.kind !== 'start' && !(before && wasBad(before) && t.kind !== 'down')) return out('repeat', t.sets || did.map(r => ({ reps: r, min: least(r, S) })), again(last, rest), keep);
    if (bad) return out('down', did.map(r => { const x = Math.max(3, r - 2); return { reps: Math.max(1, Math.min(r, x)), min: Math.max(1, x - 2) }; }), t.kind === 'start' ? 'The first guess was a lot, so 2 fewer reps per set.' : `${twice(last, before, rest)}, so 2 fewer reps per set.`, keep);
    if (did.length >= 2 && did.every(r => r >= S.ceilBody)) return out('harder', did.map(() => ({ reps: 10, min: S.afterJumpReps })), `${S.ceilBody} reps on every set, so ${/swap/.test(harderTip(ex, t.tip)) ? 'you are ready for more' : 'make each rep harder'}.`, { tip: harderTip(ex, t.tip) });
    const add = last.rating === 'easy' ? S.addRepsEasy : S.addReps;
    return out('reps', did.map(r => ({ reps: Math.max(r, Math.min(S.ceilBody, r + add)), min: least(r, S) })), last.rating === 'easy' ? `It felt easy, so ${add} more reps per set.` : `${add} more rep${add > 1 ? 's' : ''} than ${rest ? 'before the easier week' : 'last time'}.`, keep);
  }
  function progress(ex, all, today, nSets, S) {
    const info = D.EXERCISES[ex] || { start: 8 };
    const hist = usable(ex, all);
    if (isBody(ex)) return bodyProgress(ex, hist, all, today, nSets, S);
    if (!hist.length) {
      const reps = S.startReps, g = firstGuess(ex, all, today, S);
      return { kind: 'start', sets: fit([{ kg: g.kg, reps, min: S.afterJumpReps }], nSets),
        reason: `First time: a careful guess${g.from ? ` from your ${D.EXERCISES[g.from].name.toLowerCase()}` : ''}. Pick a weight you can lift for ${reps} good reps.` };
    }
    const last = hist[hist.length - 1], t = last.target || {};
    const out = (kind, sets, reason, extra) => ({ kind, sets: fit(sets, nSets), reason, ...extra });

    // Comeback
    const cb = comebackLevel(longestGap(last.date, today, all, S), S);
    if (cb) {
      const pre = t.pre || beforePain(hist) || last.sets.map(s => ({ kg: s.kg, reps: s.reps }));
      // A second break soon after the first starts from the weight before the first one, so breaks don't add up. Never more than last time.
      const from = last.sets.map((s, i) => t.pre && t.why !== 'pain' && !wasBad(last) ? { kg: Math.max(s.kg, (t.pre[i] || t.pre[t.pre.length - 1]).kg), reps: (t.pre[i] || t.pre[t.pre.length - 1]).reps } : s);
      const n = nSets > 2 ? nSets - 1 : nSets;
      const sets = last.sets.map((s, i) => { const r = Math.max(S.floorReps, Math.min(12, s.reps)); const kg = Math.min(s.kg, roundDown(from[i].kg * (1 - cb.pct / 100)));
        // On light dumbbells one step down can be half the weight. Then fewer reps do the same job: 1 rep is about 3% of your strength.
        if (100 - kg / s.kg * 100 > cb.pct + S.comebackExtra) { const f = Math.max(S.afterJumpReps, Math.min(12, s.reps, from[i].reps - Math.round(cb.pct * .3))); return { kg: s.kg, reps: f, min: Math.min(f, S.afterJumpReps) }; }
        return { kg, reps: r, min: Math.min(r, S.afterJumpReps) }; });
      return { kind: 'comeback', sets: fit(sets, n), pre, reason: comebackText(cb, from, last.sets, sets, n < nSets) };
    }

    const did = last.sets.map(s => ({ kg: s.kg, reps: s.reps }));
    const keep = t.tip ? { tip: t.tip } : {};
    if (daysBetween(last.date, today) >= S.comebackDays2) return out('repeat', did.map(s => ({ ...s, min: Math.min(s.reps, S.afterJumpReps) })), longAgo(last.date, today), { ...keep, ...(t.pre ? { pre: t.pre } : {}) });
    if (wasBad(last)) {
      // count bad sessions in a row at this level; a step down starts a new count
      const rest = rested(ex, all, last), before = hist[hist.length - 2];
      let n = 0, jump = false;
      for (let i = hist.length - 1; i >= 0 && wasBad(hist[i]); i--) {
        n++;
        const k = hist[i].target && hist[i].target.kind;
        if (k === 'up') jump = true;
        if (k === 'down' || k === 'start' || k === 'up' || k === 'comeback') break;
      }
      const minReps = Math.min(...did.map(s => s.reps));
      const lower = did.map(s => ({ kg: down(s.kg), reps: Math.max(S.floorReps, Math.min(s.reps, 12)), min: S.afterJumpReps }));
      const canDrop = did.some(s => s.kg > LOW);
      // Still looking for the first weight: go straight to one that fits, without trying the heavy one again
      if (canDrop && hist.every(p => p.target && ['start', 'down'].includes(p.target.kind))) {
        const max = sum(did.map(score)) / did.length, top = Math.max(...did.map(s => s.kg)), kg = Math.min(down(Math.min(...did.map(s => s.kg))), roundDown(max / (1 + S.startReps / 30)));
        return out('down', did.map(() => ({ kg, reps: S.startReps, min: S.afterJumpReps })), `The starting guess was heavy, so ${top - kg} kg lighter.`);
      }
      if (n >= 2) {
        if (jump && canDrop) {
          const top = Math.max(...did.map(s => s.kg));
          const back = did.map(s => ({ kg: s.kg === top ? down(s.kg) : s.kg, reps: 10, min: S.floorReps }));
          return out('down', back, `${top} kg is still a big jump. Back to ${kgText(back)}, but lowered slowly.`, { tip: 'Take 3 seconds to lower each rep.' });
        }
        if (minReps < S.floorReps && canDrop) return out('down', lower, `${twice(last, before, rest)}, so 2 kg lighter.`, keep);
        const fewer = did.map(s => { const r = Math.max(S.afterJumpReps, s.reps - 2); return { kg: s.kg, reps: r, min: Math.max(1, r - 2) }; });
        return out('down', fewer, `${twice(last, before, rest)}, so 2 fewer reps per set.`, keep);
      }
      // repeat: the same target, unless you changed the weight yourself
      const same = t.sets && t.sets.every((x, i) => !last.sets[i] || last.sets[i].kg === x.kg);
      return out('repeat', same ? t.sets : did.map(s => ({ ...s, min: least(s.reps, S) })), again(last, rest), { ...keep, ...(t.pre ? { pre: t.pre } : {}) });
    }

    // Back towards the weights from before a break, or before pain that is over
    const old = beforePain(hist), pre = old || t.pre, why = old ? 'pain' : t.why;
    if (pre) {
      const next = did.map((s, i) => { const p = pre[i] || pre[pre.length - 1]; return s.kg < p.kg ? { kg: Math.min(p.kg, up(s.kg)), reps: Math.max(S.afterJumpReps, Math.min(p.reps, Math.max(S.floorReps, Math.min(p.reps - 2, 12)))), min: S.afterJumpReps } : { kg: s.kg, reps: Math.max(s.reps, S.afterJumpReps, s.kg === p.kg ? Math.min(p.reps, s.reps + S.addRepsEasy) : 0), min: least(s.reps, S) }; });
      // Same weight as before the break: only the reps have to come back
      if (next.every((s, i) => s.kg === did[i].kg) && next.some((s, i) => s.reps > did[i].reps)) return out('return', next, 'Same weight, working the reps back up after the break.', next.some((s, i) => s.reps < (pre[i] || pre[pre.length - 1]).reps) ? { pre, ...(why ? { why } : {}) } : {});
      if (next.some((s, i) => s.kg !== did[i].kg)) {
        const done = next.every((s, i) => s.kg >= (pre[i] || pre[pre.length - 1]).kg), then = why === 'pain' ? 'pain' : 'break';
        return out('return', next, done ? `Back to ${kgText(next)}, where you were before the ${then}.` : `Working back up after the ${then}.`, { ...(done ? {} : { pre }), ...(why ? { why } : {}) });
      }
    }

    if (t.kind === 'start' && last.rating === 'easy' && did.every(s => s.kg >= 10 && s.kg < TOP))
      return out('start', did.map(s => ({ kg: up(s.kg), reps: Math.max(s.reps, S.afterJumpReps), min: S.afterJumpReps })), `The starting guess felt easy, so 2 kg more.`);

    // Sets you left out last time keep the target they had
    const tail = t.sets && did.length < t.sets.length && did.every((s, i) => s.kg === t.sets[i].kg) ? t.sets.slice(did.length).filter(s => s.kg <= Math.max(...did.map(x => x.kg))) : [];

    // Ready for the next weight?
    const kgs = did.map(s => s.kg), lo = Math.min(...kgs), hi = Math.max(...kgs);
    const full = s => s.reps >= ceil(s.kg, S), room = roomLeft(last, S), felt = room && (room.easy ? 'It felt easy' : 'You had reps to spare on the last set');
    if (did.length >= 2) {
      // Too far from your limit to grow much: go up now if the next weight still leaves a normal set, with 2 good reps to spare
      if (room && lo < TOP) {
        const to = lo < hi ? hi : up(lo), now = did.map((s, i) => s.kg === lo ? repsAt(ex, s.kg, room.max[i], to) - S.leftGood : Infinity);
        if (now.every(r => r >= S.floorReps)) return out('up', did.map((s, i) => s.kg === lo ? { kg: to, reps: between(now[i], to, S), min: S.afterJumpReps } : { ...s, min: Math.min(s.reps, S.floorReps) }), `${felt}, so ${lo < hi ? `the ${lo} kg sets go` : 'all sets go'} up to ${to} kg.`);
      }
      if (lo === hi && did.every(full)) {
        if (lo >= TOP) return out('harder', did.map(s => ({ kg: s.kg, reps: S.floorReps, min: S.afterJumpReps })), `You have outgrown ${TOP} kg here${/swap/.test(harderTip(ex, t.tip)) ? ', even the hard way' : ', so make each rep harder'}.`,
          { tip: harderTip(ex, t.tip) });
        const jumpSet = s => ({ kg: up(s.kg), reps: afterJump(ex, s.kg, s.reps, up(s.kg), S), min: S.afterJumpReps });
        if (lo >= 16) return out('up', did.map(jumpSet), `${ceil(lo, S)} reps on every set, so all go up to ${up(lo)} kg. ${S.afterJumpReps} good reps is fine.`);
        return out('up', did.map((s, i) => i === 0 ? jumpSet(s) : { ...s, min: S.floorReps }), `${ceil(lo, S)} reps on every set, so the first goes up to ${up(lo)} kg. ${S.afterJumpReps} good reps is fine.`);
      }
      // Different weights: part-way to the next one, or you chose them yourself. The lightest sets follow the heavier ones.
      if (lo < hi && did.every(s => full(s) || (s.kg === hi && s.reps >= S.floorReps))) {
        const i = kgs.indexOf(lo), move = (s, j) => lo >= 16 ? s.kg === lo : j === i;
        return out('up', [...did.map((s, j) => move(s, j) ? { kg: up(s.kg), reps: afterJump(ex, s.kg, s.reps, up(s.kg), S), min: S.afterJumpReps } : { ...s, min: Math.min(s.reps, S.floorReps) }), ...tail],
          lo >= 16 ? `Every set went well, so the ${lo} kg sets go up to ${up(lo)} kg.` : hi - lo === 2 ? `The ${hi} kg sets went well, so one more set moves up.` : `Every set went well, so the first ${lo} kg set goes up to ${up(lo)} kg.`);
      }
    }
    // Otherwise add reps
    const add = room ? S.addRepsEasy : S.addReps;
    // A later set with more reps at the same weight shows what the sets before it can do: they catch up first
    const shown = did.map((s, i) => Math.max(...did.slice(i).filter(x => x.kg === s.kg).map(x => x.reps))), level = !room && last.rating !== 'hard' && shown.some((r, i) => r > did[i].reps + add);
    const next = did.map((s, i) => ({ kg: s.kg, reps: Math.max(s.reps, S.afterJumpReps, Math.min(ceil(s.kg, S), level ? shown[i] : Math.max(shown[i], s.reps + add))), min: lo < hi && s.kg === hi ? S.afterJumpReps : least(s.reps, S) }));
    const all3 = [...next, ...tail], more = fit(all3, nSets).some((s, i) => s.reps > (did[i] || did[did.length - 1]).reps);
    return out('reps', all3, !more ? `Same again. With ${ceil(lo, S)} reps on every set, the weight goes up.` : room ? `${felt}, so more reps per set.` : level ? 'Your last set had the most reps, so the others catch up.' : `Same weight, ${add} more rep${add > 1 ? 's' : ''} than ${rested(ex, all, last) ? 'before the easier week' : 'last time'}.`, keep);
  }

  // ---- phases, streak and goal ----
  function phase(all, today, S) {
    const days = counted(all, S).map(s => s.date).filter(d => d <= today);
    if (!days.length) return { week: 1, start: today, gap: 0, fresh: true };
    let start = days[0];
    for (let i = 1; i < days.length; i++) if (daysBetween(days[i - 1], days[i]) >= S.comebackDays1) start = days[i];
    const gap = daysBetween(days[days.length - 1], today);
    if (gap >= S.comebackDays1) return { week: 1, start: today, gap, fresh: false };
    return { week: Math.floor(daysBetween(weekStart(start), today) / 7) + 1, start, gap, fresh: false };
  }
  const isEasyWeek = (all, today, S) => { const w = phase(all, today, S).week; return w >= S.easyWeekFrom && w <= S.easyWeekTo; };
  function weeks(all, S) {
    const m = {};
    for (const s of counted(all, S)) { const w = weekStart(s.date); m[w] = (m[w] || 0) + 1; }
    return m;
  }
  // The current week never breaks a streak while it is still running. Full weeks earn a week off: when a week falls
  // short, one of those is used and the streak goes on. A week off is never counted as a trained week.
  // spare: weeks off saved up. saved: the weeks (Mondays) that were covered.
  function streak(all, today, S) {
    const m = weeks(all, S), cur = weekStart(today), first = Object.keys(m).sort()[0], saved = [];
    let now = 0, best = 0, spare = 0, full = 0;
    for (let w = first; w && w <= cur; w = addDays(w, 7)) {
      if ((m[w] || 0) >= S.sessionsPerWeek) { best = Math.max(best, ++now); if (S.spareEvery && ++full % S.spareEvery === 0) spare = Math.min(S.spareMax, spare + 1); }
      else if (w === cur) break;
      else if (now && spare) { spare--; saved.push(w); }
      else now = spare = full = 0;
    }
    return { now, best, thisWeek: m[cur] || 0, spare, saved };
  }
  // After the goal the count starts a new round. Nothing is reset: total is every session ever.
  function round(total, S) {
    const n = Math.max(1, Math.ceil(total / S.goalSessions)), done = total - (n - 1) * S.goalSessions;
    return { n, done, total, full: done === S.goalSessions };
  }

  // ---- easier week ----
  // Suggested, never forced: when several exercises drop two sessions in a row, or after many steady weeks.
  const best = p => p.sets.reduce((a, s) => score(s) > score(a) ? s : a);
  const dropped = (p, prev) => !p.pain && (wasBad(p) || (!!p.target && ['reps', 'repeat'].includes(p.target.kind) && score(best(p)) < score(best(prev))));
  function easierWeek(all, today, S, declined) {
    const done = counted(all, S), last = done[done.length - 1];
    if (!last || easyOn(today, S) || daysBetween(last.date, today) >= S.comebackDays1) return null;
    if (isEasyWeek(all, today, S)) return null; // weeks 3 and 4 are already short
    if (declined && daysBetween(declined, today) < S.easierPauseDays) return null;
    const since = S.easyFrom || '', lifts = Object.keys(D.EXERCISES).filter(ex => {
      const h = normal(ex, all).slice(-3);
      return h.length === 3 && h[1].date > since && daysBetween(h[2].date, today) < 14 && dropped(h[2], h[1]) && dropped(h[1], h[0]);
    });
    if (lifts.length >= S.dropLifts) return { kind: 'drop', lifts, reason: `${lifts.length} exercises went down two sessions in a row.` };
    const from = declined > since ? declined : since; // after "Not now" the count starts again
    const m = weeks(all, S), ok = w => (m[w] || 0) >= S.sessionsPerWeek && w > from, cur = weekStart(today);
    let n = ok(cur) ? 1 : 0; for (let w = addDays(cur, -7); ok(w); w = addDays(w, -7)) n++;
    return n >= S.easierAfterWeeks ? { kind: 'weeks', weeks: n, reason: `${n} steady weeks in a row.` } : null;
  }

  // ---- runs: always a bonus, never part of the plan, the streak or the 16 ----
  const runs = all => all.filter(s => s.type === 'run' && s.status === 'done' && !s.deletedAt).sort(byTime);
  const pace = r => { const s = Math.round(r.min * 60 / r.km); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };

  // ---- muscles ----
  const MUSCLES = { chest: 'Chest', back: 'Back', lower: 'Lower back', front: 'Front of the shoulders', side: 'Side of the shoulders', rear: 'Back of the shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', core: 'Core', glutes: 'Glutes', quads: 'Front of the thighs', hams: 'Back of the thighs', calves: 'Calves' };
  const PART = { Chest: 'chest', 'Upper chest': 'chest', 'Upper back': 'back', Lats: 'back', 'Lower back': 'lower', Shoulders: 'front', 'Front shoulders': 'front', 'Side shoulders': 'side', 'Rear shoulders': 'rear', Biceps: 'biceps', Triceps: 'triceps', Forearms: 'forearms', Grip: 'forearms', Core: 'core', Glutes: 'glutes', Quads: 'quads', Hamstrings: 'hams', Calves: 'calves' };
  // A set counts 1 for the muscles it is meant for and a half for the ones that help
  function parts(ex, lib) {
    const o = {}, l = lib[ex]; if (!l) return o;
    for (const m of l.also) o[PART[m]] = .5; for (const m of l.main) o[PART[m]] = 1;
    return o;
  }
  // Shows this week, or last week as long as nothing is trained yet. Little work is judged on this week and the two before.
  function muscles(all, today, lib, S) {
    const cur = weekStart(today), from = addDays(cur, -14), done = doneSessions(all).filter(s => s.date <= today && setCount(s)), out = {};
    const past = !done.some(s => s.date >= cur), mon = past ? addDays(cur, -7) : cur;
    for (const id in MUSCLES) out[id] = { id, name: MUSCLES[id], sets: 0, two: 0, last: null, day: 0 };
    for (const s of done) for (const e of s.entries) for (const [id, w] of Object.entries(parts(e.ex, lib))) {
      const o = out[id], n = e.sets.length * w; if (!n) continue;
      if (s.date >= mon) o.sets += n; if (s.date >= from) o.two += n;
      if (w === 1) { o.day = o.last === s.date ? o.day + n : n; o.last = s.date; }
    }
    const list = Object.values(out);
    // Recovery is a rough guess from the calendar only: 2 days, or 3 after 6 or more sets
    for (const o of list) o.ready = !o.last || daysBetween(o.last, today) >= (o.day >= 6 ? 3 : 2);
    const enough = done.filter(s => s.date >= from && counts(s, S)).length >= 3;
    const low = enough ? list.filter(o => !['forearms', 'lower'].includes(o.id) && o.two < 2 * S.muscleMin).sort((a, b) => a.two - b.two) : [];
    return { list, past, low: low.map(o => ({ ...o, ex: Object.keys(lib).filter(k => parts(k, lib)[o.id] === 1).sort((a, b) => Object.values(parts(a, lib)).filter(x => x === 1).length - Object.values(parts(b, lib)).filter(x => x === 1).length)[0] })) };
  }

  // ---- what is next, and when ----
  // Each workout has a main day. If that day has passed, the next allowed day is the backup.
  // Never on Tuesday or Friday, and never the day after a session.
  const mainDays = plan => plan.order.map((k, i) => plan.workouts[k].day ?? [0, 3, 5][i] ?? 6).sort((a, b) => a - b);
  // moves: { A: { to: date, at: time } } = a session you moved yourself. It holds until that workout is done or the day has passed.
  function next(all, today, plan, S, moves = {}) {
    const done = counted(all, S), last = done[done.length - 1], days = mainDays(plan);
    const order = plan.order, turn = done.filter(s => s.workout !== EXTRA).pop(), // an extra workout never changes whose turn it is
       i = turn && !(plan.newAt && turn.startedAt < plan.newAt) ? order.indexOf(turn.workout) : -1, // a new plan starts with its first workout
       workout = order[(i + 1) % order.length];
    const mon = weekStart(today), d = dow(today), n = done.filter(s => s.date >= mon && s.date <= today).length;
    const free = day => !last || daysBetween(last.date, addDays(mon, day)) >= 2, ok = x => !D.NEVER.includes(x % 7);
    const base = { workout, doneToday: !!last && last.date === today };
    const mv = moves[workout];
    if (mv && mv.to >= today && !done.some(s => s.workout === workout && s.startedAt > mv.at)) return { ...base, date: mv.to, backup: false, moved: true };
    let day;
    if (n < days.length) day = days[n] >= d && free(days[n]) ? days[n] : [0, 1, 2, 3, 4, 5, 6].find(x => x >= d && ok(x) && free(x));
    if (day !== undefined) return { ...base, date: addDays(mon, day), backup: !!last && !days.includes(day) };
    day = [7, 8, 9, 10, 11, 12, 13].find(x => x >= 7 + days[0] && ok(x) && free(x));
    return { ...base, date: addDays(mon, day), backup: false };
  }
  // The coming sessions if each one is done on its day
  function upcoming(all, today, plan, S, moves = {}, count = 4) {
    const sim = all.slice(), out = [], fake = [{ ex: '-', sets: Array(S.minSetsToCount).fill({ kg: 2, reps: 1 }) }];
    let now = today;
    for (let i = 0; i < count; i++) {
      const x = next(sim, now, plan, S, moves);
      out.push(x); sim.push({ id: 'sim' + i, type: 'lift', status: 'done', workout: x.workout, date: x.date, startedAt: x.date + 'T23:59:59.999Z~', entries: fake }); now = x.date;
    }
    return out;
  }
  // Days worth a reminder if the app is not opened again: the day the app shows as next, the days in the plan, a
  // session you moved, and Saturday when it is the last chance for a full week. Never every day, and never on
  // Tuesday or Friday.
  function reminders(all, today, plan, S, moves = {}, days = 28) {
    const main = mainDays(plan), last = counted(all, S).pop(), shown = next(all, today, plan, S, moves).date;
    return Array.from({ length: days }, (_, i) => addDays(today, i)).flatMap(date => {
      const x = next(all, date, plan, S, moves), day = dow(date);
      if (x.date !== date || x.doneToday || (!x.moved && D.NEVER.includes(day))) return [];
      const backup = !x.moved && !main.includes(day), week = all.filter(s => counts(s, S) && s.date >= weekStart(date) && s.date <= date).length;
      if (backup && date !== shown && !(day === 5 && week)) return [];
      return [{ date, workout: x.workout, backup, full: week === S.sessionsPerWeek - 1, gap: last ? daysBetween(last.date, date) : 0 }];
    });
  }
  // What to show on each of the coming days if the app is not opened again, one row per change. For the Home Screen widget.
  function ahead(all, today, plan, S, moves = {}, days = 28) {
    const main = mainDays(plan), last = counted(all, S).pop();
    return Array.from({ length: days }, (_, i) => {
      const from = addDays(today, i), x = next(all, from, plan, S, moves);
      return { from, workout: x.workout, date: x.date, done: x.doneToday, backup: !x.moved && !main.includes(dow(x.date)), gap: last ? daysBetween(last.date, x.date) : 0 };
    });
  }
  // Days you can move a session to, over the next 10 days
  function moveDays(all, today, plan, S, moves, workout) {
    const done = counted(all, S), last = done.length ? [done[done.length - 1].date] : [], at = today + 'T23:59:59.999Z';
    return Array.from({ length: 10 }, (_, i) => addDays(today, i)).filter(x => !D.NEVER.includes(dow(x))).map(date => {
      // Play it out with the move made: later sessions shift along, and the order must still hold
      const up = upcoming(all, today, plan, S, { ...moves, [workout]: { to: date, at } }), k = up.findIndex(x => x.workout === workout), days = [...last, ...up.map(x => x.date)], me = k + last.length;
      const fits = k >= 0 && up[k].date === date && days.every((x, n) => !n || x > days[n - 1]);
      return { date, fits, close: fits && [me - 1, me + 1].some(n => days[n] && Math.abs(daysBetween(days[n], date)) === 1) };
    }).filter(x => x.fits).map(({ date, close }) => ({ date, close }));
  }

  // ---- building a workout ----
  function build(key, mode, all, today, plan, S, pain = {}) {
    const w = plan.workouts[key], easy = mode !== 'short' && isEasyWeek(all, today, S);
    let items = mode === 'short' ? w.items.slice(0, S.shortExercises) : w.items;
    let sets = items.map((it, i) => mode === 'short' ? S.shortSets : easy ? Math.min(S.easyWeekSets, it.sets) : it.sets);
    const make = () => items.map((it, i) => ({ ex: it.ex, ...(it.pair ? { pair: it.pair } : {}), target: suggest(it.ex, all, today, sets[i], S, pain[it.ex] && pain[it.ex].on), sets: [], rating: null, skipped: false }));
    const limit = mode === 'short' ? Infinity : mode === 'mid' ? S.midMinutes : S.fullMinutes;
    const order = e => S.fewChanges ? fewerChanges(e) : e;
    let out = order(make());
    // Too long for the time you have: the last exercises give way first, the first ones stay.
    while (minutes(out, mode, S) > limit) {
      let i = sets.length - 1; while (i >= 3 && sets[i] <= 2) i--;
      if (i >= 3) sets[i]--;
      else if (items.length > 3) { items = items.slice(0, -1); sets = sets.slice(0, -1); }
      else if ((i = sets.findLastIndex(n => n > 2)) >= 0) sets[i]--;
      else break;
      out = order(make());
    }
    return out;
  }

  // ---- fewer weight changes ----
  // How often the dumbbells must be adjusted, counting from one set to the next
  function changes(entries) {
    let n = 0, kg = null;
    for (const s of steps(entries)) { const t = entries[s.e].target.sets, k = t[Math.min(s.set, t.length - 1)].kg; if (!k) continue; if (kg !== null && k !== kg) n++; kg = k; }
    return n;
  }
  const permute = a => a.length < 2 ? [a] : a.flatMap((x, i) => permute([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]));
  // The first two exercises keep their place. The rest may change order, and a pair with two different weights is done one after the other.
  function fewerChanges(entries) {
    const units = [];
    for (const e of entries) { const u = e.pair && units.find(x => x[0].pair === e.pair); u ? u.push(e) : units.push([e]); }
    const loose = units.map(u => u.length > 1 && new Set(u.flatMap(e => e.target.sets.map(s => s.kg)).filter(Boolean)).size > 1 ? u.map(e => { const { pair, ...r } = e; return { ...r, split: pair }; }) : u);
    const head = loose.slice(0, 2), tail = loose.slice(2);
    let best = loose.flat(), cost = changes(best);
    // Small lifts stay after the big ones, so tired arms never limit a row
    const small = u => (D.EXERCISES[u[0].ex] || {}).rest === 'short', fine = p => p.every((u, i) => !i || !small(p[i - 1]) || small(u));
    if (tail.length > 1 && tail.length < 7) for (const p of permute(tail).filter(fine)) { const o = [...head, ...p].flat(), c = changes(o); if (c < cost) { best = o; cost = c; } }
    return best;
  }

  const planned = e => e.cut ? e.sets.length : Math.max(e.target.sets.length + (e.extra || 0), e.sets.length);
  // Order of all sets. Paired exercises alternate.
  function steps(entries) {
    const out = [], seen = new Set();
    entries.forEach((e, i) => {
      if (seen.has(i)) return;
      const group = e.pair ? entries.map((x, j) => j).filter(j => entries[j].pair === e.pair) : [i];
      group.forEach(j => seen.add(j));
      const n = Math.max(...group.map(j => planned(entries[j])));
      for (let k = 0; k < n; k++) for (const j of group) if (k < planned(entries[j])) out.push({ e: j, set: k });
    });
    return out;
  }
  const open = (entries, st) => !entries[st.e].skipped && entries[st.e].sets.length <= st.set;
  function current(entries, focus) {
    const all = steps(entries).filter(s => open(entries, s));
    return (focus != null && all.find(s => s.e === focus)) || all[0] || null;
  }
  function restAfter(entries, e, mode, S) {
    const x = entries[e], info = D.EXERCISES[x.ex] || {};
    if (x.pair) { const g = entries.filter(y => y.pair === x.pair); if (g.indexOf(x) < g.length - 1) return S.restPair; }
    const r = info.rest === 'short' ? S.restShort : S.restLong;
    return mode === 'short' ? Math.min(r, S.restShortVersion) : r;
  }
  function minutes(entries, mode, S) {
    let t = mode === 'short' ? 150 : mode === 'mid' ? 200 : 300;
    for (const s of steps(entries)) t += ((D.EXERCISES[entries[s.e].ex] || {}).perSide ? 80 : 40) + restAfter(entries, s.e, mode, S);
    return Math.round(t / 60);
  }

  // ---- swapping ----
  // Up to three exercises for the same muscles that are not already in the workout
  // Ones you reported pain on come last. pain: { ex: { on } }
  function alternatives(ex, inUse, lib, max = 3, pain = {}) {
    const g = lib[ex] && lib[ex].group, same = Object.keys(lib).filter(k => lib[k].group === g), also = Object.keys(lib).filter(k => (lib[k].fits || []).includes(g));
    const hurts = k => (pain[k] && pain[k].on ? 1 : 0);
    return [...same, ...also].filter(k => k !== ex && !inUse.includes(k)).sort((a, b) => hurts(a) - hurts(b)).slice(0, max);
  }
  // Sets already done stay with the old exercise; the new one takes over the sets that are left.
  function swapEntry(entries, i, ex, all, today, S, pain = {}) {
    const old = entries[i], left = Math.max(1, planned(old) - old.sets.length), out = entries.slice();
    const fresh = { ex, ...(old.pair ? { pair: old.pair } : {}), target: suggest(ex, all, today, left, S, pain[ex] && pain[ex].on), sets: [], rating: null, skipped: false, from: old.ex };
    if (old.sets.length) out.splice(i, 1, { ...old, cut: true, noRate: true, skipped: false }, fresh); else out[i] = fresh;
    return out;
  }
  function swapPlan(plan, key, from, to) {
    const p = JSON.parse(JSON.stringify(plan));
    for (const it of p.workouts[key].items) if (it.ex === from) it.ex = to;
    return p;
  }

  // ---- plan generator ----
  // Every workout covers the whole body: legs, chest, back, hips, shoulders, arms. Focus muscles come first and get one more exercise.
  const SLOTS = [['squat', 'chest', 'back', 'hinge', 'side'], ['squat', 'press', 'back', 'hinge', 'biceps', 'triceps'], ['hinge', 'chest', 'back', 'squat', 'side', 'biceps']];
  const NAMES = ['A', 'B', 'C'];
  function generate({ goal, days, time, bench, focus }, lib, needsBench, S) {
    const used = {}, plan = { v: 1, order: [], workouts: {} };
    const pick = (g, taken) => {
      const c = Object.keys(lib).filter(k => lib[k].group === g && (bench || !needsBench.includes(k)) && !taken.includes(k));
      return c.sort((a, b) => (used[a] || 0) - (used[b] || 0))[0]; // least used so far, else the first in the library
    };
    // The first pick of each group per workout, so the usual answers give your starting plan
    const FIRST = { A: ['goblet-squat', 'db-bench-press', 'one-arm-row', 'romanian-deadlift', 'lateral-raise'], B: ['bulgarian-split-squat', 'seated-shoulder-press', 'two-arm-row', 'db-hip-thrust', 'db-curl', 'overhead-triceps'], C: [] };
    days.slice().sort((a, b) => a - b).forEach((day, i) => {
      const key = NAMES[i], extra = focus.slice(0, 2), slots = [...SLOTS[i]], taken = [], items = [];
      const order = [...slots.filter(g => extra.includes(g)), ...extra.filter(g => !slots.includes(g)), ...slots.filter(g => !extra.includes(g)), ...extra.filter(g => slots.includes(g))];
      for (const g of order) {
        const ex = FIRST[key].find(k => lib[k].group === g && !taken.includes(k) && (bench || !needsBench.includes(k))) || pick(g, taken);
        if (!ex) continue;
        taken.push(ex); used[ex] = (used[ex] || 0) + 1;
        items.push({ ex, sets: goal === 'habit' ? 2 : (goal === 'strength' && items.length < 2) || (goal === 'muscle' && days.length < 3 && ['chest', 'side'].includes(g)) ? 4 : 3 });
      }
      // 15 minutes is the same as the short version: three exercises, 2 sets each
      if (time <= 15) items.splice(0, items.length, ...items.slice(0, S.shortExercises).map(x => ({ ...x, sets: Math.min(x.sets, S.shortSets) })));
      const bi = items.find(x => lib[x.ex].group === 'biceps'), tr = items.find(x => lib[x.ex].group === 'triceps');
      if (bi && tr && Math.abs(items.indexOf(bi) - items.indexOf(tr)) === 1) bi.pair = tr.pair = 'arms';
      const mode = time <= 15 ? 'short' : time <= 30 ? 'mid' : 'full', est = () => minutes(items.map(x => ({ ...x, target: { sets: Array(x.sets).fill({ kg: 10, reps: 8 }) }, sets: [] })), mode, S);
      while (est() > Math.max(time, 16) && items.length > 2) { const long = items.findLastIndex(x => x.sets > 2); if (long >= 3) items[long].sets--; else { const gone = items.pop(); if (gone.pair) items.forEach(x => { if (x.pair === gone.pair) delete x.pair; }); } }
      while (est() > Math.max(time, 16) && items.some(x => x.sets > 2)) items[items.findLastIndex(x => x.sets > 2)].sets--;
      plan.order.push(key); plan.workouts[key] = { name: 'Workout ' + key, day, items };
    });
    return plan;
  }
  const validPlan = p => !!p && Array.isArray(p.order) && p.order.length > 0 && !!p.workouts && p.order.every(k => { const w = p.workouts[k]; return w && typeof w.name === 'string' && Array.isArray(w.items) && w.items.length > 0 && w.items.every(i => i && D.EXERCISES[i.ex] && i.sets >= 1 && i.sets <= 8); });

  // Moves one exercise up (-1) or down (+1). An alternating pair always moves as one block, so it is never pulled apart.
  function moveItem(items, i, by) {
    const blocks = []; for (const it of items) { const b = blocks[blocks.length - 1]; if (it.pair && b && b[0].pair === it.pair) b.push(it); else blocks.push([it]); }
    const a = blocks.findIndex(b => b.includes(items[i])), j = a + by;
    if (!blocks[j]) return items;
    [blocks[a], blocks[j]] = [blocks[j], blocks[a]];
    return blocks.flat();
  }

  // ---- graph and week ----
  // Best set of a day: weight and reps combined into one number (weight × (1 + reps / 30))
  // Without weight it is simply the reps. Easier weeks are left out, they are meant to be lower.
  const score = s => s.kg ? s.kg * (1 + s.reps / 30) : s.reps;
  const series = (ex, all) => normal(ex, all).map(p => { const b = best(p); return { date: p.date, kg: b.kg, reps: b.reps, score: Math.round(score(b) * 10) / 10 }; });
  function week(all, monday, S) {
    const list = counted(all, S).filter(s => weekStart(s.date) === monday), better = [], ran = runs(all).filter(r => weekStart(r.date) === monday);
    for (const s of list) for (const e of s.entries) {
      if (!e.sets.length) continue;
      const before = series(e.ex, all.filter(x => x.date < monday)).pop(), now = series(e.ex, [s]).pop();
      if (before && now.score > before.score && !better.some(b => b.ex === e.ex)) better.push({ ex: e.ex, from: before, to: now });
    }
    const mins = s => Math.max(0, Math.round((Date.parse(s.endedAt || s.startedAt) - Date.parse(s.startedAt)) / 6e4));
    return { sessions: list.length, short: list.filter(s => s.mode === 'short').length, runs: ran.length, km: Math.round(ran.reduce((n, r) => n + r.km, 0) * 10) / 10, sets: list.reduce((n, s) => n + setCount(s), 0), minutes: list.reduce((n, s) => n + mins(s), 0), better };
  }

  // ---- records: heaviest weight, and most reps at a weight you have used before ----
  function records(session, all) {
    const before = all.filter(s => isDone(s) && s.id !== session.id && s.startedAt < session.startedAt), out = [];
    for (const e of session.entries) {
      const old = perfs(e.ex, before).flatMap(p => p.sets);
      if (!old.length || !e.sets.length) continue;
      const max = Math.max(...old.map(s => s.kg)), top = Math.max(...e.sets.map(s => s.kg));
      if (top > max) { out.push({ ex: e.ex, kind: 'weight', kg: top, reps: Math.max(...e.sets.filter(s => s.kg === top).map(s => s.reps)) }); continue; }
      let best = null;
      for (const kg of new Set(e.sets.map(s => s.kg))) {
        const prev = old.filter(s => s.kg === kg).map(s => s.reps), now = Math.max(...e.sets.filter(s => s.kg === kg).map(s => s.reps));
        if (prev.length && now > Math.max(...prev) && (!best || kg > best.kg)) best = { ex: e.ex, kind: 'reps', kg, reps: now };
      }
      if (best) out.push(best);
    }
    return out;
  }
  // The ids of all workouts with a heavier weight than ever before, in one go through the history: records() for each would be slow.
  // One more rep is a record too, but that happens almost every time, so it would mark nearly every workout.
  function heaviest(all) {
    const out = new Set(), max = {};
    for (const s of all.filter(isDone).sort((a, b) => a.startedAt < b.startedAt ? -1 : 1)) {
      const tops = s.entries.filter(e => e.sets.length).map(e => [e.ex, Math.max(...e.sets.map(x => x.kg))]);
      if (tops.some(([ex, kg]) => kg > max[ex])) out.add(s.id);
      for (const [ex, kg] of tops) max[ex] = Math.max(max[ex] ?? 0, kg);
    }
    return out;
  }
  // Did the set you just logged beat everything before it? Compares with earlier workouts and the sets before it today.
  function newRecord(session, i, all) {
    const e = session.entries[i], at = sets => records({ ...session, entries: [{ ...e, sets }] }, all)[0], now = at(e.sets), was = at(e.sets.slice(0, -1));
    if (!now || (was && was.kind === now.kind && was.kg === now.kg && (now.kind === 'weight' || was.reps >= now.reps))) return null;
    return now;
  }

  // ---- warm-up sets ----
  // The warm-up covers the first exercise. Later ones get one light set, but only when they are heavy and use muscles that
  // are still cold. The weight that is already on the dumbbells is used when it is light enough.
  function warmup(entries, i, lib, S, mode) {
    const e = entries[i], info = D.EXERCISES[e.ex], kg = e.target.sets[0].kg;
    if (!i || !info || info.rest !== 'long' || isBody(e.ex) || e.sets.length || kg < S.warmFrom) return null;
    const worked = entries.filter(x => x !== e && x.sets.length), main = x => Object.entries(parts(x.ex, lib)).filter(([, w]) => w === 1).map(([m]) => m);
    const warm = new Set(worked.flatMap(main));
    if (!worked.length || main(e).some(m => warm.has(m))) return null;
    // The exercise trained last decides what is on the dumbbells now. A single dumbbell says nothing about the other one.
    const last = worked.map(x => ({ x, s: x.sets[x.sets.length - 1] })).sort((a, b) => ((a.s.at || '') < (b.s.at || '') ? -1 : 1)).pop();
    const on = info.load === 'single' || (D.EXERCISES[last.x.ex] || {}).load === 'pair' ? last.s.kg : 0;
    if (on >= kg * .4 && on <= kg * .75) return { kg: on, reps: 6, ready: true };
    return mode === 'short' ? null : { kg: roundDown(kg * .6), reps: 6, ready: false };
  }

  // ---- months ----
  const month = d => d.slice(0, 7);
  const addMonths = (m, n) => { const x = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n; return `${Math.floor(x / 12)}-${pad(x % 12 + 1)}`; };
  const minutesOf = s => Math.max(0, Math.round((Date.parse(s.endedAt || s.startedAt) - Date.parse(s.startedAt)) / 6e4));
  // Everything that was moved: both dumbbells, and both sides
  const moved = e => { const x = D.EXERCISES[e.ex] || {}; return e.sets.reduce((n, s) => n + s.kg * s.reps, 0) * (x.load === 'pair' ? 2 : 1) * (x.perSide ? 2 : 1); };
  function monthReport(all, m, S) {
    const lifts = doneSessions(all).filter(s => month(s.date) === m && setCount(s)), ran = runs(all).filter(r => month(r.date) === m), w = weeks(all, S), days = {}, better = [];
    for (const r of ran) days[r.date] = { run: true };
    for (const s of lifts) days[s.date] = { ...days[s.date], lift: s.workout };
    const first = m + '-01', before = all.filter(s => s.date < first), rows = [];
    for (let d = weekStart(first); d < addMonths(m, 1) + '-01'; d = addDays(d, 7)) rows.push({ monday: d, full: (w[d] || 0) >= S.sessionsPerWeek, days: Array.from({ length: 7 }, (_, i) => addDays(d, i)).map(x => month(x) === m ? { date: x, ...days[x] } : null) });
    for (const ex of new Set(lifts.flatMap(s => s.entries.filter(e => e.sets.length).map(e => e.ex)))) {
      const top = l => l.length ? l.reduce((a, b) => b.score > a.score ? b : a) : null, was = top(series(ex, before)), now = top(series(ex, lifts));
      if (was && now && now.score > was.score) better.push({ ex, from: was, to: now, pct: now.score / was.score - 1 });
    }
    return { month: m, sessions: lifts.filter(s => counts(s, S)).length, sets: lifts.reduce((n, s) => n + setCount(s), 0), minutes: lifts.reduce((n, s) => n + minutesOf(s), 0), kg: lifts.reduce((n, s) => n + s.entries.reduce((k, e) => k + moved(e), 0), 0),
      runs: ran.length, km: Math.round(ran.reduce((n, r) => n + r.km, 0) * 10) / 10, weeks: rows, better: better.sort((a, b) => b.pct - a.pct) };
  }
  // How much stronger than at the start, averaged over the exercises done at least 3 times. The better of the first two
  // sessions against the better of the last two, so one careful first guess or one bad day doesn't decide it.
  function strength(all) {
    const list = Object.keys(D.EXERCISES).filter(ex => !isBody(ex)).flatMap(ex => {
      const a = series(ex, all).map(x => x.score); if (a.length < 3) return [];
      return [{ ex, pct: Math.max(...a.slice(-2)) / Math.max(...a.slice(0, 2)) - 1 }];
    });
    return { n: list.length, pct: list.length ? Math.round(list.reduce((s, x) => s + x.pct, 0) / list.length * 100) : 0, list };
  }

  // ---- exercises that stand still ----
  // No heavier weight, no better set and no better average than before for S.stuckAfter sessions, without a break, pain or a harder version
  // that explains it. After a step down the count starts again, so climbing back is never called standing still. seen: { ex: the day you said "Keep it" }.
  function stuck(all, today, S, seen = {}, pain = {}) {
    return Object.keys(D.EXERCISES).filter(ex => {
      const every = normal(ex, all), h = every.slice(Math.max(0, every.findLastIndex(p => p.target && p.target.kind === 'down'))), n = S.stuckAfter, late = h.slice(-n), old = h.slice(0, -n), t = p => p.target || {};
      if (!n || h.length <= n || (pain[ex] && pain[ex].on) || (seen[ex] && daysBetween(seen[ex], today) < S.stuckPause)) return false;
      if (daysBetween(h[h.length - 1].date, today) >= S.comebackDays1 || late.some(p => p.pain || t(p).tip || t(p).pre || ['start', 'comeback', 'return'].includes(t(p).kind))) return false;
      if (late.some((p, i) => daysBetween((late[i - 1] || old[old.length - 1]).date, p.date) >= S.comebackDays1)) return false;
      const top = (l, f) => Math.max(...l.map(f)), kg = p => top(p.sets, s => s.kg), sc = p => score(best(p)), avg = p => sum(p.sets.map(score)) / p.sets.length;
      return [kg, sc, avg].every(f => top(late, f) <= top(old, f) + 1e-9);
    });
  }

  // ---- Saturday extra ----
  // Three small exercises, 2 sets each, for the muscles that got the least work in the last two weeks. Nothing heavy, so
  // Monday stays fresh. Exercises from your plan and ones that hurt are left out.
  const EXTRA = 'extra';
  function extra(all, today, lib, plan, S, pain = {}) {
    const sets = Object.fromEntries(muscles(all, today, lib, S).list.map(m => [m.id, m.two])), used = new Set(plan.order.flatMap(k => plan.workouts[k].items.map(i => i.ex)));
    const main = ex => Object.entries(parts(ex, lib)).filter(([, w]) => w === 1).map(([m]) => m), need = ex => Math.min(...main(ex).map(m => sets[m]));
    const pool = Object.keys(lib).filter(ex => D.EXERCISES[ex] && D.EXERCISES[ex].rest === 'short' && !used.has(ex) && !(pain[ex] && pain[ex].on)).sort((a, b) => need(a) - need(b)), out = [];
    for (const ex of pool) if (out.length < 3 && !out.some(o => main(o).some(m => main(ex).includes(m)))) out.push(ex);
    const entries = out.map(ex => ({ ex, target: suggest(ex, all, today, S.shortSets, S), sets: [], rating: null, skipped: false }));
    return { entries, muscles: out.map(ex => MUSCLES[main(ex)[0]]), minutes: minutes(entries, 'short', S) };
  }

  // ---- a workout you forgot to log ----
  // Filled with what the plan suggested for that day. You correct it afterwards.
  function forgotten(key, date, id, all, plan, S, pain) {
    const past = all.filter(s => s.date < date), at = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), 12).toISOString();
    return { id, type: 'lift', workout: key, name: plan.workouts[key].name, mode: 'full', status: 'done', date, startedAt: at, endedAt: at, warm: true, later: true, rest: null, draft: null,
      entries: build(key, 'full', past, date, plan, S, pain).map(e => ({ ...e, sets: e.target.sets.map(s => ({ kg: s.kg, reps: s.reps })) })) };
  }
  return { EXTRA, extra, round, newRecord, warmup, month, addMonths, monthReport, strength, stuck, forgotten, reminders, ahead, localDate, addDays, daysBetween, dow, weekStart, roundDown, up, down, ceil, setCount, isDone, counts, counted, doneSessions, perfs, longestGap, wasBad, suggest, changes, generate, validPlan, moveItem, series, week, upcoming, moveDays, mainDays, alternatives, isBody, easyOn, easierWeek, runs, pace, muscles, MUSCLES, swapEntry, swapPlan, phase, isEasyWeek, streak, next, build, planned, steps, current, restAfter, minutes, records, heaviest };
})();
if (typeof module !== 'undefined') module.exports = Engine;
