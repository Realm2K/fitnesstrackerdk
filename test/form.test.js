// Form and contact checks for every exercise, on the real skin surface.  node test/form.test.js [ids] [-v]
const D = require('../js/3d/body.js'), R = require('../js/3d/rig.js'), M = require('../js/3d/moves.js'), T = require('../js/3d/three.js');
const buf = (s, A) => { const b = Buffer.from(s, 'base64'); return new A(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const P = buf(D.pos, Int16Array), SI = buf(D.si, Uint8Array), SW = buf(D.sw, Uint8Array), part = buf(D.part, Uint8Array), N = D.n, mats = new Float32Array(D.bones.length * 16);
const main = Array.from({ length: N }, (_, i) => D.bones[SI[i * 4]]);
function skin(s) { R.matrices(s, mats); const o = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const x = P[i * 3] / 1e4, y = P[i * 3 + 1] / 1e4, z = P[i * 3 + 2] / 1e4; for (let k = 0; k < 4; k++) { const w = SW[i * 4 + k] / 255; if (!w) continue; const m = SI[i * 4 + k] * 16; for (let a = 0; a < 3; a++) o[i * 3 + a] += w * (mats[m + a] * x + mats[m + 4 + a] * y + mats[m + 8 + a] * z + mats[m + 12 + a]); } } return o; }
const arm = b => /wrist|finger|lowerarm/.test(b), v3 = (o, i) => new T.Vector3(o[i * 3], o[i * 3 + 1], o[i * 3 + 2]);
// depth of a point inside a padded box: bench parts
function pads(ex) { const l = []; for (const b of ex.bench || []) { const base = new T.Matrix4().makeRotationY(R.rad(b.turn || 0)).setPosition(b.at[0], 0, b.at[1]); l.push([base.clone().multiply(new T.Matrix4().makeTranslation(0, .41, .16)), [.14, .03, .15]]); l.push([base.clone().multiply(new T.Matrix4().makeTranslation(0, .44, 0)).multiply(new T.Matrix4().makeRotationX(R.rad(b.angle || 0))).multiply(new T.Matrix4().makeTranslation(0, -.03, -.405)), [.14, .03, .4]]); } return l.map(([m, h]) => [m.invert(), h]); }
const inBox = (p, [m, h]) => { const q = p.clone().applyMatrix4(m); return Math.min(h[0] - Math.abs(q.x), h[1] - Math.abs(q.y), h[2] - Math.abs(q.z)); };
const inDb = (p, d) => { const q = p.clone().sub(d.at), a = q.dot(d.dir), r = Math.sqrt(Math.max(0, q.lengthSq() - a * a)), x = Math.abs(a); return x > .166 ? -1 : x > .074 ? Math.min(.078 - r, .166 - x, x - .074 + .02) : .0145 - r; };
const padTop = b => new T.Matrix4().makeRotationY(R.rad(b.turn || 0)).setPosition(b.at[0], 0, b.at[1]).multiply(new T.Matrix4().makeTranslation(0, .44, 0)).multiply(new T.Matrix4().makeRotationX(R.rad(b.angle || 0))).invert();
const toDb = (p, d) => { const q = p.clone().sub(d.at), a = Math.abs(q.dot(d.dir)), r = Math.sqrt(Math.max(0, q.lengthSq() - a * a)); return Math.min(Math.hypot(Math.max(0, r - .078), Math.max(0, .074 - a, a - .128)), Math.hypot(Math.max(0, r - .0145), Math.max(0, a - .17))); };
const ids = process.argv.slice(2).filter(x => x[0] !== '-'), all = ids.length ? ids : Object.keys(M.LIST); let bad = 0;
for (const id of all) {
  const ex = M.LIST[id], box = pads(ex), out = [], say = (t, m) => out.push(`${t}: ${m}`); let prev, near = -9, gap = 9;
  for (let k = 0; k <= 10; k++) {
    const t = k / 10, s = M.at(id, t), o = skin(s); let low = 9, lowB = '', worst = {}, touch = -9;
    const lo = {}; near = -9; for (let i = 0; i < N; i++) { const p = v3(o, i), b = main[i]; if (p.y < (lo[b] ?? 9)) lo[b] = p.y;
      for (const x of box) { const d = inBox(p, x); touch = Math.max(touch, d); if (d > .012) worst['bench/' + b] = Math.max(worst['bench/' + b] || 0, d); }
      if (!/wrist|finger/.test(b)) for (const d of s.dbs) { const e = inDb(p, d); if (!/arm/.test(b)) near = Math.max(near, e > -.9 ? e : -9); if (e > .012) worst['dumbbell/' + b] = Math.max(worst['dumbbell/' + b] || 0, e); } }
    for (const c of 'LR') { const z = R.V(0, 0, 1).applyQuaternion(s.q['upperleg02.' + c]), f = R.V(0, 0, 1).applyQuaternion(s.q['lowerleg01.' + c]); if (z.angleTo(f) * 57.3 > 150) say(t, `${c} leg twisted`); }
    for (const [b, y] of Object.entries(lo)) if (y < -.012) say(t, `${b} ${(y * 100).toFixed(1)} cm under the floor`);
    for (const [b, y] of Object.entries(worst)) if (y > (b.startsWith('bench') ? .03 : .015)) say(t, `${b} overlaps ${(y * 100).toFixed(1)} cm`);
    for (const d of s.dbs) for (const e of [-1, 1]) { const y = d.at.y + d.dir.y * e * .15 - .078 * Math.sqrt(1 - d.dir.y ** 2); if (y < -.01) say(t, `dumbbell ${(y * 100).toFixed(1)} cm under the floor`); }
    if (s.dbs.length === 2) { const g = s.dbs[0].at.distanceTo(s.dbs[1].at); gap = Math.min(gap, g); }
    for (const c of 'LR') { const i = s.info[c], g = s.pose.legs[c];
      if (i.short > .012) say(t, `${c} hand ${(i.short * 100).toFixed(1)} cm out of reach`); if (i.legShort > .008) say(t, `${c} foot ${(i.legShort * 100).toFixed(1)} cm out of reach`);
      if (i.kneeFlex > 145) say(t, `${c} knee ${i.kneeFlex.toFixed(0)}`); if (i.flex > 148) say(t, `${c} elbow ${i.flex.toFixed(0)}`);
      const wr = i.f.angleTo(i.d) * 57.3; if (wr > (ex.flatHands ? 100 : 88)) say(t, `${c} wrist bent ${wr.toFixed(0)}`); if (Math.abs(i.roll) > 120) say(t, `${c} forearm turned ${i.roll.toFixed(0)}`);
      const cap = R.V(0, 0, 1).applyQuaternion(s.q['upperleg02.' + c]), away = R.sub(i.knee, i.hip.clone().lerp(i.ankle, .5)); if (i.kneeFlex > 15 && cap.dot(away) < 0) say(t, `${c} kneecap faces backwards`);
      // knee over the foot, seen from above
      if (!g.pitch && !g.foot && !g.free && g.ankle && g.ankle[1] < .08) { const kn = R.sub(i.knee, i.ankle), side = kn.x * i.foot.z - kn.z * i.foot.x; if (Math.abs(side) > .07) say(t, `${c} knee ${(side * 100).toFixed(0)} cm beside the foot line`); const shin = Math.atan2(kn.x * i.foot.x + kn.z * i.foot.z, kn.y) * 57.3; if (shin > (g.back ? 48 : 42)) say(t, `${c} shin leans ${shin.toFixed(0)}`); } }
    // What must rest does rest: head, shoulder blades and hips on the bench or the floor
    if (s.pose.lean < -5 && id !== 'db-hip-thrust') { const F = ex.bench ? padTop(ex.bench[0]) : new T.Matrix4(), g = { head: 9, spine01: 9, root: 9 }; for (let i = 0; i < N; i++) if (main[i] in g) g[main[i]] = Math.min(g[main[i]], v3(o, i).applyMatrix4(F).y); if (id === 'glute-bridge') delete g.root; for (const b in g) if (g[b] > (b === 'head' && ex.bench && ex.bench[0].angle > 70 ? .04 : .02)) say(t, `${b} hangs ${(g[b] * 100).toFixed(1)} cm above what it should rest on`); }
    // Dumbbells stay close to the legs in the deadlifts
    if (/romanian|rdl/.test(id)) { let g = 9; for (let i = 0; i < N; i++) if (/leg|root/.test(main[i])) for (const d of s.dbs) g = Math.min(g, toDb(v3(o, i), d)); if (g > .035) say(t, `dumbbells ${(g * 100).toFixed(1)} cm from the legs`); }
    if (/split-squat|lunge|db-squat|deadlift|rdl|calf/.test(id)) for (const c of 'LR') if (s.info[c].flex > 15) say(t, `${c} arm does not hang straight: ${s.info[c].flex.toFixed(0)}`);
    if (ex.balanced) { const e = s.com.z - s.over; if (Math.abs(e) > .02) say(t, `balance off by ${(e * 100).toFixed(1)} cm`); }
    if (prev) for (const b of ['wrist.L', 'wrist.R', 'lowerarm01.L', 'lowerarm01.R', 'lowerleg01.L', 'root', 'head']) { const j = s.o[b].distanceTo(prev.o[b]); if (j > .16) say(t, `${b} jumps ${(j * 100).toFixed(0)} cm`); }
    prev = s; if (process.argv.includes('-v') && (k === 0 || k === 10)) { const i = s.info.L; console.log(`  ${id} t${t} knee ${i.kneeFlex.toFixed(0)} hip ${i.hipFlex.toFixed(0)} elbow ${i.flex.toFixed(0)}/${s.info.R.flex.toFixed(0)} arm ${i.up.toFixed(0)} roll ${i.roll.toFixed(0)} touch ${(touch * 100).toFixed(1)} db ${(near*100).toFixed(1)} low ${JSON.stringify(Object.fromEntries(Object.entries(lo).filter(e => e[1] < .03).map(e => [e[0], +(e[1] * 100).toFixed(1)])))}`); }
  }
  if (gap < (ex.close ? .155 : .17)) out.push(`dumbbells only ${(gap * 100).toFixed(0)} cm apart`);
  console.log(out.length ? 'x ' + id : 'ok ' + id); const seen = {}; for (const l of out) { const k = l.replace(/^[\d.]+: /, '').replace(/[-\d.]+/, '#'); (seen[k] = seen[k] || []).push(l); } for (const l of Object.values(seen)) console.log('    ' + l[l.length - 1] + (l.length > 1 ? ` (${l.length} moments, from ${l[0].split(':')[0]})` : '')); bad += out.length ? 1 : 0;
}
process.exitCode = bad ? 1 : 0;
