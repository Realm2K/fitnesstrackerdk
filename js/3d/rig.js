// From "where should the hips, hands and feet be" to the position of every bone.
// Metres. y is up, the figure faces +z, its left side is +x. The floor is y = 0.
const Rig = (() => {
  const T = typeof THREE !== 'undefined' ? THREE : require('./three.js'), D = typeof BODY !== 'undefined' ? BODY : require('./body.js');
  const V = (x, y, z) => new T.Vector3(x, y, z), rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI, cl = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
  const J = {}; for (const k in D.joints) J[k] = V(...D.joints[k]); for (const k in D.extra) J[k] = V(...D.extra[k]);
  const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), sub = (a, b) => a.clone().sub(b), cross = (a, b) => a.clone().cross(b), unit = v => v.clone().normalize();
  const HIP = J['upperleg01.L'].clone().add(J['upperleg01.R']).multiplyScalar(.5); // middle between the hip joints
  const MID = J['upperarm01.L'].clone().add(J['upperarm01.R']).multiplyScalar(.5);
  // Rotation that carries one pair of directions onto another
  const frame = (d, a) => { const x = unit(d), z = unit(cross(x, a)), y = cross(z, x); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); };
  const carry = (d0, a0, d1, a1) => frame(d1, a1).multiply(frame(d0, a0).invert());
  const axis = (v, d) => new T.Quaternion().setFromAxisAngle(v, rad(d));
  // How far q turns around the direction n
  const twist = (q, n) => { let a = 2 * Math.atan2(q.x * n.x + q.y * n.y + q.z * n.z, q.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };
  const turnTo = (u, w, t) => new T.Quaternion().slerp(new T.Quaternion().setFromUnitVectors(u, w), t);
  const slerp = (a, b, t) => a.clone().slerp(b, t);

  const REST = {};
  for (const s of ['L', 'R']) {
    const S = J['upperarm01.' + s], E = J['lowerarm01.' + s], W = J['wrist.' + s], H = J['upperleg01.' + s], K = J['lowerleg01.' + s], A = J['foot.' + s];
    const u = unit(sub(E, S)), f = unit(sub(W, E)), d = unit(sub(J['knuckle.' + s], W)), th = unit(sub(J['index.' + s], J['pinky.' + s]));
    REST[s] = { u, f, bend: unit(cross(u, f)), d, thumb: th, L1: S.distanceTo(E), L2: E.distanceTo(W), thigh: unit(sub(K, H)), shank: unit(sub(A, K)), T1: H.distanceTo(K), T2: K.distanceTo(A) };
  }
  const SPINE = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'], NECK = ['neck01', 'neck02', 'neck03', 'head'];
  // Middle of a two-bone limb; pole says which way it points
  function middle(a, c, l1, l2, pole) {
    const v = sub(c, a), d = Math.min(v.length(), (l1 + l2) * .9995), n = unit(v), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    const p = pole.clone().addScaledVector(n, -pole.dot(n)).normalize();
    return { mid: a.clone().addScaledVector(n, k).addScaledVector(p, h), end: a.clone().addScaledVector(n, d), short: v.length() - d };
  }

  // The trunk alone: at([x, y, z]) is a point fixed to the ribs, measured from between the shoulders; hipAt the same for the pelvis
  function trunk(p) {
    const qp = axis(Y, p.turn || 0).multiply(axis(X, p.lean || 0)).multiply(axis(Z, p.tip || 0)), qc = qp.clone().multiply(axis(Y, p.twistUp || 0)).multiply(axis(X, p.bend || 0));
    let o = sub(J.root, HIP).applyQuaternion(qp).add(V(...p.hip)), last = 'root', ql = qp;
    SPINE.forEach((b, i) => { o = sub(J[b], J[last]).applyQuaternion(ql).add(o); ql = slerp(qp, qc, (i + 1) / 5); last = b; });
    return { qc, qp, at: v => V(...v).add(MID).sub(J.spine01).applyQuaternion(qc).add(o), dir: v => V(...v).applyQuaternion(qc), hipAt: v => V(...v).applyQuaternion(qp).add(V(...p.hip)) };
  }

  /* pose: hip [x,y,z] middle of the hips, lean / turn / tip of the pelvis in degrees, bend: extra lean of the chest,
     twistUp, look: extra lean of the head, neck: extra lean of the neck below it. legs {L,R}: ankle [x,y,z], toe: degrees out, pitch: heel up, pole.
     arms {L,R}: grip [x,y,z] with thumb and elbow directions (hang: a: the height follows from an arm that hangs with the elbow bent only a degrees), or up and fore directions with thumb; back: shoulder blade back, hand: own hand direction. */
  function solve(p) {
    const q = {}, o = {}, info = { L: {}, R: {} };
    const qp = axis(Y, p.turn || 0).multiply(axis(X, p.lean || 0)).multiply(axis(Z, p.tip || 0));
    const qc = qp.clone().multiply(axis(Y, p.twistUp || 0)).multiply(axis(X, p.bend || 0)), qh = qc.clone().multiply(axis(X, p.look || 0)).multiply(axis(Y, p.lookSide || 0));
    const hip = V(...p.hip), from = (parent, b) => sub(J[b], J[parent]).applyQuaternion(q[parent]).add(o[parent]);
    q.root = qp; o.root = sub(J.root, HIP).applyQuaternion(qp).add(hip);
    let last = 'root';
    SPINE.forEach((b, i) => { o[b] = from(last, b); q[b] = slerp(qp, qc, (i + 1) / 5); last = b; });
    const qn = p.neck === undefined ? null : qc.clone().multiply(axis(X, p.neck)); // the neck on its own, so the head can rest flat on a bench or the floor
    NECK.forEach((b, i) => { o[b] = from(last, b); q[b] = !qn ? slerp(qc, qh, (i + 1) / 4) : i < 2 ? slerp(qc, qn, (i + 1) / 2) : slerp(qn, qh, (i - 1) / 2); last = b; });
    for (const s of ['L', 'R']) {
      const R = REST[s], m = s === 'L' ? 1 : -1, a = p.arms[s], g = p.legs[s], n = b => b + '.' + s, I = info[s];
      // ---- arm ----
      const vec = v => v.isVector3 ? v : V(...v), down = V(0, -1, 0).applyQuaternion(qc);
      let S, W, E, qs, up = 0, u, f, d, th, nrm;
      th = unit(vec(a.thumb));
      for (let i = 0; i < 14; i++) {
        // The shoulder blade follows the arm: about 1 degree for every 3 once the arm is above 30
        qs = qc.clone().multiply(axis(Z, m * cl((up - 30) * .27, 0, 38) + m * (a.shrug || 0))).multiply(axis(Y, m * (a.back || 0)));
        o[n('clavicle')] = from('spine01', n('clavicle')); q[n('clavicle')] = qs;
        o[n('shoulder01')] = from(n('clavicle'), n('shoulder01')); q[n('shoulder01')] = qs;
        S = from(n('shoulder01'), n('upperarm01'));
        if (a.up) { u = unit(vec(a.up)); f = unit(vec(a.fore)); E = S.clone().addScaledVector(u, R.L1); W = E.clone().addScaledVector(f, R.L2); }
        else {
          const G = vec(a.grip); f = f || unit(sub(G, S)); d = a.hand ? unit(vec(a.hand)) : f;
          const t2 = th.clone().addScaledVector(d, -th.dot(d)).normalize(); nrm = cross(d, t2).multiplyScalar(m);
          const want = a.wrist ? G : G.clone().addScaledVector(d, -(a.reach ?? .083)).addScaledVector(nrm, -(a.palm ?? .032));
          if (a.hang) want.y = S.y - Math.sqrt(R.L1 ** 2 + R.L2 ** 2 + 2 * R.L1 * R.L2 * Math.cos(rad(a.hang)) - (want.x - S.x) ** 2 - (want.z - S.z) ** 2);
          const r = middle(S, want, R.L1, R.L2, unit(vec(a.elbow))); E = r.mid; W = r.end; I.short = r.short; u = unit(sub(E, S)); f = f.clone().lerp(unit(sub(W, E)), .7).normalize();
          if (i === 13) f = unit(sub(W, E));
        }
        up = mix(up, deg(u.angleTo(down)), .8);
      }
      d = a.hand ? unit(vec(a.hand)) : f; const t2 = th.clone().addScaledVector(d, -th.dot(d)).normalize(); nrm = cross(d, t2).multiplyScalar(m);
      const flex = deg(u.angleTo(f)); let bend = cross(u, f);
      if (flex < 8) { const e = a.elbow ? unit(vec(a.elbow)) : null, b2 = e ? cross(e, u) : cross(u, V(0, 0, 1)); bend = bend.lengthSq() < 1e-6 ? b2 : bend.normalize().lerp(b2.normalize(), 1 - flex / 8); }
      bend.normalize();
      const qu = carry(R.u, R.bend, u, bend), qf = carry(R.f, R.bend, f, bend), qw = carry(R.d, R.thumb, d, t2);
      const u0 = R.u.clone().applyQuaternion(qs), swing = new T.Quaternion().setFromUnitVectors(u0, u).multiply(qs);
      q[n('upperarm01')] = slerp(swing, qu, .5); q[n('upperarm02')] = qu; o[n('upperarm01')] = S; o[n('upperarm02')] = S.clone().addScaledVector(u, J[n('upperarm01')].distanceTo(J[n('upperarm02')]));
      const roll = twist(qw.clone().multiply(qf.clone().invert()), f);
      const by = k => new T.Quaternion().setFromAxisAngle(f, roll * k).multiply(qf);
      q[n('lowerarm01')] = by(.2); q[n('lowerarm02')] = by(.65); q[n('wrist')] = qw;
      o[n('lowerarm01')] = E; o[n('lowerarm02')] = E.clone().addScaledVector(f, J[n('lowerarm01')].distanceTo(J[n('lowerarm02')])); o[n('wrist')] = W;
      // fingers close around the handle
      const curl = a.curl ?? 1, side = R.thumb;
      for (let i = 1; i <= 5; i++) {
        let par = n('wrist');
        for (let j = 1; j <= 3; j++) {
          const b = n(`finger${i}-${j}`); o[b] = from(par, b);
          const amt = i === 1 ? [18, 28, 38][j - 1] : [62, 82, 46][j - 1] - (a.hand ? 0 : 0);
          const ax = i === 1 ? unit(R.d.clone().multiplyScalar(m).addScaledVector(R.thumb, .35 * m)) : side.clone().multiplyScalar(-m);
          q[b] = q[par].clone().multiply(new T.Quaternion().setFromAxisAngle(ax, rad(amt * (i === 1 ? a.thumbCurl ?? curl : curl)))); par = b;
        }
      }
      Object.assign(I, { shoulder: S, elbow: E, wrist: W, u, f, d, thumb: t2, palm: nrm, flex, up, roll: deg(roll), grip: W.clone().addScaledVector(d, a.reach ?? .083).addScaledVector(nrm, a.palm ?? .032) });
      // ---- leg ----
      const H = sub(J[n('upperleg01')], HIP).applyQuaternion(qp).add(hip), toe = m * (g.toe || 0) + (g.turn || 0), fwd = axis(Y, toe);
      const qfoot = g.foot || fwd.clone().multiply(axis(X, g.pitch || 0)), ball = J[n('toes')], A = g.ankle ? V(...g.ankle) : sub(J[n('foot')], ball).applyQuaternion(qfoot).add(V(...g.ball));
      const pole = g.pole ? vec(g.pole) : Z.clone().applyQuaternion(fwd), r = middle(H, A, R.T1, R.T2, pole), K = r.mid, A1 = r.end, th1 = unit(sub(K, H)), sh = unit(sub(A1, K));
      const hinge = unit(cross(th1, sh).lengthSq() > .02 ? cross(sh, th1) : cross(pole, th1).negate()), h0 = V(1, 0, 0);
      const hn = (hinge.dot(cross(pole, th1).negate()) < 0 ? hinge.clone() : hinge.clone().negate()); // points to the body's left, like h0
      const qt = carry(R.thigh, h0, th1, hn), qsn = carry(R.shank, h0, sh, hn), t0 = R.thigh.clone().applyQuaternion(qp), sw = new T.Quaternion().setFromUnitVectors(t0, th1).multiply(qp);
      q[n('upperleg01')] = slerp(sw, qt, .6); q[n('upperleg02')] = qt; q[n('lowerleg01')] = qsn; q[n('lowerleg02')] = qsn; q[n('foot')] = qfoot; q[n('toes')] = g.flat ? fwd.clone() : qfoot;
      o[n('upperleg01')] = H; o[n('upperleg02')] = H.clone().addScaledVector(th1, J[n('upperleg01')].distanceTo(J[n('upperleg02')])); o[n('lowerleg01')] = K; o[n('lowerleg02')] = K.clone().addScaledVector(sh, J[n('lowerleg01')].distanceTo(J[n('lowerleg02')])); o[n('foot')] = A1; o[n('toes')] = from(n('foot'), n('toes'));
      Object.assign(I, { hip: H, knee: K, ankle: A1, toe: o[n('toes')], legShort: r.short, kneeFlex: deg(th1.angleTo(sh)), hipFlex: deg(th1.angleTo(V(0, -1, 0).applyQuaternion(qp))), foot: Z.clone().applyQuaternion(fwd) });
    }
    return { q, o, info, chest: qc, pelvis: qp, headQ: qh, hipMid: hip };
  }
  // Where the whole body's weight is, with usual segment shares. load: [[kg, point], ...]
  function balance(s, load = [], body = 80) {
    const c = V(0, 0, 0); let w = 0; const add = (m, v) => { c.addScaledVector(v, m); w += m; }, half = (a, b, k) => a.clone().lerp(b, k);
    const neck = s.o.neck01, head = V(0, .1, .03).applyQuaternion(s.headQ).add(s.o.head);
    add(body * .081, head); add(body * .497, half(s.hipMid, neck, .47).add(V(0, 0, .02).applyQuaternion(s.chest)));
    for (const k of ['L', 'R']) { const i = s.info[k]; add(body * .028, half(i.shoulder, i.elbow, .44)); add(body * .022, half(i.elbow, i.grip, .6)); add(body * .1, half(i.hip, i.knee, .43)); add(body * .0465, half(i.knee, i.ankle, .43)); add(body * .0145, half(i.ankle, i.toe, .5)); }
    for (const [m, v] of load) add(m, v);
    return c.multiplyScalar(1 / w);
  }
  // 4x4 matrices for the skin, in the order of BODY.bones
  function matrices(s, out) {
    const m = new T.Matrix4(), one = V(1, 1, 1), t = V(0, 0, 0);
    D.bones.forEach((b, i) => { t.copy(J[b]).negate().applyQuaternion(s.q[b]).add(s.o[b]); m.compose(t, s.q[b], one).toArray(out, i * 16); });
    return out;
  }
  return { solve, trunk, balance, matrices, J, REST, HIP, MID, V, rad, deg, mix, cl, unit, sub, cross, axis, turnTo };
})();
if (typeof module !== 'undefined') module.exports = Rig;
