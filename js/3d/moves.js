// Every exercise as a movement of real joints. t runs from 0 (start position) to 1 (end position).
const Moves = (() => {
  const R = typeof Rig !== 'undefined' ? Rig : require('./rig.js'), { V, mix, rad, deg, cl } = R, TOP = .44, ANK = .072;
  const sin = d => Math.sin(rad(d)), cos = d => Math.cos(rad(d)), M = { L: 1, R: -1 };
  const both = f => ({ L: f(1), R: f(-1) });
  const feet = (x, toe, z = 0) => both(m => ({ ankle: [m * x, ANK, z], toe }));
  // Hip height when the knees are bent by k degrees and the hips are dz behind or in front of the ankles
  const T1 = R.REST.L.T1, T2 = R.REST.L.T2, reach = k => Math.sqrt(T1 * T1 + T2 * T2 + 2 * T1 * T2 * cos(k)), overAnkle = (k, dx, dz) => ANK + Math.sqrt(reach(k) ** 2 - dx * dx - dz * dz);
  // Direction that starts straight down and swings a degrees up towards the way "to" points (level)
  const swing = (a, to) => { const l = Math.hypot(to[0], to[2]); return [to[0] / l * sin(a), -cos(a), to[2] / l * sin(a)]; };
  const hold = s => ['L', 'R'].map(k => ({ at: s.info[k].grip, dir: s.info[k].thumb }));
  // Arms hanging with a dumbbell each: x to the side, z in front, elbows nearly straight
  const hang = (x, z, o) => both(m => ({ grip: [m * x, 0, z], hang: 8, thumb: [0, 0, 1], elbow: [m * .3, 0, -1], ...(o && o(m)) }));
  const inFront = m => ({ thumb: [-m, 0, .3], elbow: [m, 0, -.5], back: 6 }); // in front of the legs, palms towards them
  const BACK = -90; // lying face up
  const FLAT = { look: -6, neck: -24 }; // back of the head resting on what the back lies on
  const LIE = .088, SIT = .1; // hip joints above the bench when lying and sitting

  const arc = (a, b, t) => { const u = V(...a).normalize(), w = V(...b).normalize(); return u.applyQuaternion(R.turnTo(u, w, t)); };
  // Hips and lean when lying on a bench back set to g degrees (0 = flat)
  const onBench = g => { const s = g ? Math.max(0, (SIT - LIE * cos(g)) / sin(g)) : -.1; return { hip: [0, TOP + LIE * cos(g) + s * sin(g), LIE * sin(g) - s * cos(g)], lean: BACK + g }; };
  const seated = (lean = 2) => ({ hip: [0, TOP + SIT, .15], lean, legs: both(m => ({ ankle: [m * .17, ANK, .55], toe: 10, pole: [m * .17, 1, .8] })) });
  const upright = onBench(80); upright.hip[2] -= .026;
  const benchFeet = (z, x = .24) => both(m => ({ ankle: [m * x, ANK, z], toe: 18, pole: [m * .25, 1, .8] }));
  // Two hands cupped under the top plate of one upright dumbbell. w: wrists, tilt: how far the dumbbell leans back
  const cup = (p, w, tilt, elbow) => { const q = R.axis(V(1, 0, 0), -tilt), ax = V(0, 1, 0).applyQuaternion(q), bk = V(0, 0, -1).applyQuaternion(q);
    p.arms = both(m => ({ wrist: true, grip: w.clone().add(V(m * .064, 0, 0)), hand: V(-m * .5, .14, -.87).applyQuaternion(q), thumb: V(-m * .87, .1, .5).applyQuaternion(q), elbow: elbow(m), curl: .22 }));
    p.dbs = [{ at: w.clone().addScaledVector(ax, -.03).addScaledVector(bk, .07), dir: ax }]; return p; };
  // Straight body on the toes, shoulders at height y, hands on a surface at height h
  const FT = R.sub(R.J['foot.L'], R.J['toes.L']);
  const plank = (y, top, h, zh) => { const make = lean => { const pitch = lean - 8, a = FT.clone().setX(0).applyQuaternion(R.axis(V(1, 0, 0), pitch)).add(V(0, .02, 0)), hip = a.clone().addScaledVector(V(0, cos(lean), sin(lean)), (T1 + T2) * .996);
      return { hip: hip.toArray(), lean, look: -12, legs: both(m => ({ ball: [m * .09, .02, 0], pitch, flat: true, pole: [0, -1, .2] })) }; };
    const fit = y => { let a = 40, b = 100; for (let i = 0; i < 30; i++) { const c = (a + b) / 2; if (R.trunk(make(c)).at([0, 0, 0]).y > y) a = c; else b = c; } return make(a); };
    const s = R.trunk(fit(top)).at([0, 0, 0]), p = fit(y); p.arms = both(m => ({ wrist: true, grip: [m * .25, h + .052, s.z + zh], hand: [m * .06, -.13, 1], thumb: [-m, .05, 0], elbow: [m * .9, .15, -1], curl: -.12, thumbCurl: -.7 })); return p; };
  // Hinged forward with the left hand on the bench, right arm free
  const propped = lean => { const p = { hip: [0, .82, -.12], lean, bend: -8, look: -12, legs: { L: { ankle: [.13, ANK, .03], toe: 5 }, R: { ankle: [-.14, ANK, -.5], toe: 5, back: true } } }, s = R.trunk(p).at([0, 0, 0]);
    p.left = { wrist: true, grip: [.15, TOP + .055, s.z + .01], hand: [0, -.12, 1], thumb: [-1, 0, 0], elbow: [1, 0, -.6], curl: .12 }; return p; };
  const down = (a, m, x = .12) => { const v = V(...a); v.x += m * x; return v.normalize(); };
  const handOnHip = (p, m) => ({ wrist: true, grip: R.trunk(p).hipAt([m * .215, .085, -.03]), hand: [-m * .25, -.35, 1], thumb: [0, 1, .35], elbow: [m, 0, -.45], curl: .3 });
  const press = (m, t, e0 = 118) => { const e = mix(e0, 9, t); return { up: [m * sin(e) * cos(30), cos(e), sin(e) * sin(30)], fore: [m * mix(.02, -.08, t), 1, mix(0, -.05, t)], thumb: [-m, 0, -.35] }; };
  // Curl by the side. twist: 0 = palms face each other the whole way, 1 = palms up
  const curl = (m, t, o = {}) => { const f = mix(o.from ?? 20, o.to ?? 137, t), k = o.hammer ? 0 : 1, a = k * mix(o.start ?? 50, 90, cl((t - (o.wait ?? 0)) * 1.7, 0, 1)), th = V(m * sin(a), sin(f) * cos(a), cos(f) * cos(a));
    return { up: V(...swing(mix(3, 8, t), [0, 0, mix(-.4, 1, t)])).add(V(m * (o.out ?? .34), 0, 0)).normalize(), fore: V(...swing(f, [m * .1, 0, 1])).add(V(m * (mix(.2, 0, t) + (o.wide || 0) * Math.sin(Math.PI * t)), 0, 0)).normalize(), thumb: th, elbow: [0, 0, -1] }; };
  const lieFloor = { hip: [0, LIE, 0], lean: BACK };
  const legAt = (x, len, th) => ({ ankle: [x, LIE + len * sin(th), len * cos(th)], pitch: -(90 + th) + 18, pole: [0, cos(th), -sin(th)].map((v, i) => v + (i === 1 ? .001 : 0)) });
  const palmsDown = z => both(m => ({ wrist: true, grip: [m * .27, .048, z], hand: [0, -.12, 1], thumb: [-m, .05, 0], elbow: [m, .1, 0], curl: -.12, thumbCurl: -.7 }));

  const LIST = {
    'goblet-squat': { first: 'lower', db: 1, yaw: 48, kg: [14], balanced: true, pose: (t, z) => {
      const p = { hip: [0, mix(.93, .475, t), z], lean: mix(3, 36, t), bend: mix(0, -9, t), look: mix(0, -22, t), legs: feet(.175, 20) }, b = R.trunk(p);
      const c = b.at([0, -.115, mix(.198, .21, t)]), up = b.dir([0, 1, 0]).lerp(V(0, 1, 0), .5).normalize(), w = b.dir([0, 0, 1]);
      p.arms = both(m => ({ wrist: true, grip: c.clone().addScaledVector(up, -.005).add(V(m * .062, 0, 0)).addScaledVector(w, -.02), hand: up.clone().add(V(-m * .1, 0, 0)).addScaledVector(w, .25), thumb: w.clone().negate(), elbow: [m * .35, -1, -.2], curl: .35 }));
      p.dbs = [{ at: c, dir: up }]; return p; } },
    'db-bench-press': { first: 'lower', db: 2, yaw: 62, kg: [12, 12], bench: [{ at: [0, 0] }], pose: t => ({
      hip: [0, TOP + LIE, .1], lean: BACK, ...FLAT, legs: both(m => ({ ankle: [m * .25, ANK, .47], toe: 18, pole: [m * .25, 1, .8] })),
      arms: both(m => { const e = mix(10, 111, t), a = 50; return { up: [m * sin(e) * sin(a), cos(e), sin(e) * cos(a)], fore: [m * mix(-.12, .02, t), 1, mix(-.04, 0, t)], thumb: [-m, 0, -.4], back: 14, shrug: -14 }; }) }) },
    'one-arm-row': { first: 'lift', db: 1, only: 'R', yaw: -58, kg: [14], bench: [{ at: [.12, .56], turn: 180 }], pose: t => {
      const p = propped(78), a = mix(0, 96, t); p.arms = { L: p.left, R: { up: down(swing(a, [-.14, 0, -1]), -1, .15), fore: [mix(-.05, -.05, t), -1, mix(0, .06, t)], thumb: [0, 0, 1], back: mix(-10, 20, t) } }; return p; } },
    // z of the dumbbells: as close to the legs as they get without touching, measured on the skin
    'romanian-deadlift': { first: 'lower', db: 2, yaw: 78, kg: [14, 14], balanced: true, pose: (t, z) => {
      const k = mix(8, 24, t), p = { hip: [0, overAnkle(k, .01, z), z], lean: mix(2, 76, t), bend: mix(0, -7, t), look: mix(0, -14, t), legs: feet(.12, 6) };
      return { ...p, arms: hang(mix(.17, .15, t), .165 - .18 * t + .016 * t * t + .078 * t ** 3, inFront) }; } },
    'lateral-raise': { first: 'lift', db: 2, yaw: 18, kg: [4, 4], balanced: true, pose: (t, z) => ({
      hip: [0, overAnkle(10, .01, z), z], lean: 6, legs: feet(.12, 8), arms: both(m => { const a = mix(13, 84, t); return { up: swing(a, [m, 0, .24]), fore: swing(a + mix(3, 2, t), [m, 0, .24 + mix(.4, .12, t)]), thumb: [0, 0, 1], elbow: [m * .2, 0, -1] }; }) }) },
    'bulgarian-split-squat': { first: 'lower', db: 2, yaw: 66, kg: [6, 6], bench: [{ at: [-.25, -.66], turn: -90 }], pose: t => {
      const p = { hip: [0, mix(.9, .53, t), mix(.09, -.06, t)], lean: mix(8, 20, t), look: mix(0, -8, t), legs: { L: { ankle: [.1, ANK, .27], toe: 4 }, R: { ankle: [-.11, TOP + .055, -.6], pitch: 172, pole: [-.05, -1, .5] } } }, s = R.trunk(p).at([0, 0, 0]);
      return { ...p, arms: hang(.285, s.z + .01) }; } },
    'seated-shoulder-press': { first: 'lift', db: 2, yaw: 40, kg: [8, 8], bench: [{ at: [0, -.02], angle: 80 }], pose: t => ({
      ...upright, look: 5, neck: -30, legs: benchFeet(.42, .2), arms: both(m => press(m, t)) }) },
    'two-arm-row': { first: 'lift', db: 2, yaw: 66, kg: [12, 12], balanced: true, pose: (t, z) => {
      const a = mix(2, 80, t); return { hip: [0, overAnkle(28, .02, z), z], lean: 68, bend: -8, look: -12, legs: feet(.13, 8), arms: both(m => ({ up: down(swing(a, [m * .38, 0, -1]), m, .13), fore: [m * mix(.13, 0, t), -1, mix(.04, .05, t)], thumb: [-m * .75, 0, 1], back: mix(-8, 20, t) })) }; } },
    'db-hip-thrust': { first: 'lift', hold: 1000, db: 1, yaw: 66, kg: [18], bench: [{ at: [-.25, -.2], turn: -90 }], pose: t => {
      const lean = mix(-52, -91, t), edge = V(0, TOP + .005, -.075), q = R.axis(V(1, 0, 0), lean), hip = edge.clone().sub(V(0, .29, -.082).applyQuaternion(q));
      const p = { hip: [0, hip.y, hip.z], lean, look: mix(8, 42, t), legs: both(m => ({ ankle: [m * .17, ANK, .62], toe: 12, pole: [m * .25, 1, .5] })) }, b = R.trunk(p), c = b.hipAt([0, mix(.10, .05, t), mix(.225, .2, t)]);
      p.arms = both(m => ({ grip: c.clone().add(V(m * .165, 0, 0)), palm: .012, reach: .075, hand: b.dir([-m * .1, -1, .25]), thumb: b.dir([0, .25, 1]), elbow: [m, .1, -.3], curl: .3 })); p.dbs = [{ at: c, dir: V(1, 0, 0) }]; return p; } },
    'db-curl': { first: 'lift', db: 2, yaw: 42, kg: [8, 8], balanced: true, pose: (t, z) => ({
      hip: [0, overAnkle(8, .01, z), z], lean: 1, legs: feet(.12, 8), arms: both(m => curl(m, t)) }) },
    'overhead-triceps': { first: 'lower', db: 1, yaw: 74, kg: [8], balanced: true, pose: (t, z) => {
      const p = { hip: [0, overAnkle(8, .01, z), z], lean: 1, legs: feet(.13, 8) }, s = R.trunk(p).at([0, 0, 0]), a = mix(1, 9, t), f = mix(14, 122, t);
      return cup(p, V(0, s.y + .055 + .24 * cos(a) + mix(.31, .23, t) * cos(f), s.z + .24 * sin(a) + .01 - .23 * sin(f)), 0, m => [m * .75, .3, 1]); } },
    // ---- squats ----
    'db-squat': { first: 'lower', db: 2, yaw: 58, kg: [12, 12], balanced: true, pose: (t, z) => {
      const p = { hip: [0, mix(.93, .475, t), z], lean: mix(3, 40, t), bend: mix(0, -8, t), look: mix(0, -22, t), legs: feet(.15, 16) }, s = R.trunk(p).at([0, 0, 0]);
      return { ...p, arms: hang(mix(.3, .36, Math.min(1, t * 1.5)), s.z - mix(0, .06, t)) }; } },
    'split-squat': { first: 'lower', db: 2, yaw: 66, kg: [8, 8], pose: t => {
      const p = { hip: [0, mix(.82, .515, t), mix(.0, -.07, t)], lean: mix(5, 10, t), legs: { L: { ankle: [.1, ANK, .3], toe: 4 }, R: { ball: [-.1, .02, -.42], pitch: mix(38, 52, t), flat: true, pole: [0, -.4, 1] } } }, s = R.trunk(p).at([0, 0, 0]);
      return { ...p, arms: hang(.305, s.z + .01) }; } },
    'reverse-lunge': { first: 'lower', db: 2, yaw: 66, kg: [8, 8], pose: t => {
      const k = cl(t / .7, 0, 1), st = k * k * (3 - 2 * k), low = t * t * (3 - 2 * t), p = { hip: [mix(0, .015, st), mix(.925, .515, low), mix(.02, -.34, t)], lean: mix(3, 12, t), legs: { L: { ankle: [.1, ANK, 0], toe: 5 }, R: { ball: [mix(-.1, -.12, st), .02 + .07 * Math.sin(Math.PI * st), mix(.125, -.67, st)], pitch: mix(0, 52, st), flat: true, pole: [0, -.4, 1] } } }, s = R.trunk(p).at([0, 0, 0]);
      return { ...p, arms: hang(.305, s.z + .01) }; } },
    // ---- chest ----
    'incline-press': { first: 'lower', db: 2, yaw: 58, kg: [10, 10], bench: [{ at: [0, 0], angle: 30 }], pose: t => {
      const p = { ...onBench(30), look: -4, neck: -26 }, b = R.trunk(p); p.legs = benchFeet(p.hip[2] + .42); const low = m => b.dir([m * sin(109) * sin(55), -sin(109) * cos(55), cos(109)]).toArray();
      p.arms = both(m => ({ up: arc([m * .14, 1, .06], low(m), t), fore: [m * mix(-.12, .02, t), 1, 0], thumb: [-m, 0, -.4], back: 12, shrug: -8 })); return p; } },
    'floor-press': { first: 'lower', hold: 1000, db: 2, yaw: 62, kg: [12, 12], pose: t => ({
      ...lieFloor, ...FLAT, legs: both(m => ({ ankle: [m * .15, ANK, .42], toe: 8, pole: [m * .1, 1, .3] })),
      arms: both(m => { const e = mix(10, 99, t), a = 52; return { up: [m * sin(e) * sin(a), cos(e), sin(e) * cos(a)], fore: [m * mix(-.12, .02, t), 1, 0], thumb: [-m, 0, -.4], back: 8, shrug: -10 }; }) }) },
    'squeeze-press': { first: 'lower', db: 2, yaw: 62, kg: [8, 8], bench: [{ at: [0, 0] }], close: true, pose: t => {
      const p = { ...onBench(0), ...FLAT, legs: benchFeet(.47) }, b = R.trunk(p);
      p.arms = both(m => ({ grip: b.at([m * .08, mix(-.05, -.12, t), mix(.525, .235, t)]), thumb: [0, 0, -1], elbow: [m * .75, -.35, 1] })); return p; } },
    'push-up': { first: 'lower', db: 0, yaw: 68, flatHands: true, pose: t => plank(mix(.55, .195, t), .55, 0, .0) },
    'incline-push-up': { first: 'lower', db: 0, yaw: 68, flatHands: true, bench: [{ at: [-.25, 1.02], turn: -90 }], pose: t => plank(mix(.985, .64, t), .985, TOP, .05) },
    // ---- back ----
    'chest-supported-row': { first: 'lift', db: 2, yaw: 62, kg: [10, 10], bench: [{ at: [0, 0], turn: 180, angle: 45 }], pose: t => {
      const s = .26, n = .125, a = mix(2, 78, t), wd = mix(.13, .26, t), p = { hip: [0, TOP + s * sin(45) + n * cos(45), s * cos(45) - n * sin(45)], lean: 45, look: -10, legs: both(m => ({ ball: [m * .22, .02, -.38], pitch: 25, flat: true, toe: 6, pole: [m * .3, 0, 1] })) };
      p.arms = both(m => ({ up: down(swing(a, [m * .38, 0, -1]), m, wd), fore: [m * mix(.13, .04, t), -1, .02], thumb: [0, 0, 1], back: mix(-8, 20, t) })); return p; } },
    'db-pullover': { first: 'lower', db: 1, yaw: 74, kg: [10], bench: [{ at: [0, 0] }], pose: t => {
      const p = { ...onBench(0), hip: [0, TOP + LIE, 0], ...FLAT, legs: benchFeet(.42) }, s = R.trunk(p).at([0, 0, 0]), a = mix(-3, 76, t);
      return cup(p, V(0, s.y + (.49 + .094 * t ** 1.6) * cos(a), s.z - .03 * cos(a) - (.49 + .094 * t ** 1.6) * sin(a)), a * .3, m => [m, .25, .2]); } },
    // ---- hips ----
    'single-leg-rdl': { first: 'lower', db: 2, yaw: 76, kg: [8, 8], balanced: true, pose: (t, z) => {
      const k = mix(10, 24, t), l = mix(4, 74, t), h = mix(16, 78, t), p = { hip: [-.045, overAnkle(k, .03, z), z], lean: l, bend: mix(0, -6, t), look: mix(0, -12, t) }, hr = p.hip[0] - .09, len = (T1 + T2) * mix(.955, .985, t);
      p.legs = { L: { ankle: [.015, ANK, 0], toe: 4 }, R: { ankle: [hr, p.hip[1] - len * cos(h), z - len * sin(h)], pitch: h + mix(8, 12, t), pole: [0, -sin(h), cos(h)] } };
      p.arms = hang(mix(.19, .17, t), .182 - .104 * t - .06 * t * t + .093 * t ** 3, inFront); for (const k of ['L', 'R']) p.arms[k].grip[0] += p.hip[0]; return p; } },
    'glute-bridge': { first: 'lift', hold: 1000, db: 1, yaw: 66, kg: [14], pose: t => {
      // The hips roll up off the floor while the upper back and the back of the head stay on it
      const lean = mix(-90, -121, t), hip = V(0, .012, -.42).sub(V(0, .42, -.096).applyQuaternion(R.axis(V(1, 0, 0), lean)));
      const p = { hip: [0, mix(.089, .29, t), hip.z], lean, bend: mix(0, 8, t), look: mix(-5, 18, t), neck: mix(-28, 41, t), legs: both(m => ({ ankle: [m * .15, ANK, .32], toe: 8, pole: [m * .15, 1, .4] })) }, b = R.trunk(p), c = b.hipAt([0, mix(.12, .06, t), mix(.215, .2, t)]);
      p.arms = both(m => ({ grip: c.clone().add(V(m * .165, 0, 0)), palm: .012, reach: .075, hand: b.dir([-m * .1, -1, .25]), thumb: b.dir([0, .25, 1]), elbow: [m, -.2, -.2], curl: .3 })); p.dbs = [{ at: c, dir: V(1, 0, 0) }]; return p; } },
    // ---- shoulders ----
    'standing-press': { first: 'lift', db: 2, yaw: 36, kg: [8, 8], balanced: true, pose: (t, z) => ({ hip: [0, overAnkle(7, .02, z), z], lean: 0, legs: feet(.12, 8), arms: both(m => press(m, t)) }) },
    'one-arm-press': { first: 'lift', db: 1, only: 'R', yaw: -36, kg: [8], balanced: true, pose: (t, z) => { const p = { hip: [0, overAnkle(7, .02, z), z], lean: 0, legs: feet(.13, 8) }; p.arms = { L: handOnHip(p, 1), R: press(-1, t) }; return p; } },
    'seated-lateral-raise': { first: 'lift', db: 2, yaw: 26, kg: [4, 4], bench: [{ at: [0, 0] }], pose: t => ({ ...seated(3), arms: both(m => { const a = mix(14, 84, t); return { up: swing(a, [m, 0, mix(0, .24, t)]), fore: swing(a + 2, [m, 0, mix(.1, .36, t)]), thumb: [0, 0, 1], elbow: [m * .2, 0, -1] }; }) }) },
    'one-arm-lateral-raise': { first: 'lift', db: 1, only: 'R', yaw: -20, kg: [4], balanced: true, bench: [{ at: [.52, .2], angle: 80 }], pose: (t, z) => ({ hip: [0, overAnkle(8, .01, z), z], lean: 2, legs: feet(.12, 8), arms: {
      L: { wrist: true, grip: [.46, 1.275, .01], hand: [.45, -.12, .9], thumb: [-.9, 0, .45], elbow: [.7, -1, -.6], curl: .45 }, R: (a => ({ up: swing(a, [-1, 0, .24]), fore: swing(a + 2, [-1, 0, mix(.6, .36, t)]), thumb: [0, 0, 1], elbow: [-.2, 0, -1] }))(mix(10, 84, t)) } }) },
    'rear-raise': { first: 'lift', db: 2, yaw: 34, kg: [4, 4], balanced: true, pose: (t, z) => ({ hip: [0, overAnkle(26, .02, z), z], lean: 72, bend: -8, look: -10, legs: feet(.13, 8), arms: both(m => { const a = mix(6, 91, t); return { up: swing(a, [m, 0, .1]), fore: swing(a - mix(-2, 14, t), [m, 0, .22]), thumb: [0, 0, 1], elbow: [m, 1, 0], back: mix(-6, 14, t) }; }) }) },
    // ---- arms ----
    'hammer-curl': { first: 'lift', db: 2, yaw: 58, kg: [8, 8], balanced: true, pose: (t, z) => ({ hip: [0, overAnkle(8, .01, z), z], lean: 1, legs: feet(.12, 8), arms: both(m => curl(m, t, { hammer: true, from: 8, out: .24 })) }) },
    'seated-curl': { first: 'lift', db: 2, yaw: 50, kg: [8, 8], bench: [{ at: [0, 0] }], pose: t => ({ ...seated(2), arms: both(m => curl(m, t, { start: 8, from: 6, out: .3, wait: .35, wide: .2 })) }) },
    'incline-curl': { first: 'lift', db: 2, yaw: 58, kg: [6, 6], bench: [{ at: [0, 0], angle: 60 }], pose: t => { const p = { ...onBench(60), look: -1, neck: -28 }; p.legs = benchFeet(p.hip[2] + .42, .2); p.arms = both(m => curl(m, t, { start: 8, from: 6, out: .3, wait: .38, wide: .22 })); return p; } },
    'lying-triceps': { first: 'lower', db: 2, yaw: 70, kg: [4, 4], bench: [{ at: [0, 0] }], pose: t => ({ ...onBench(0), ...FLAT, legs: benchFeet(.47), arms: both(m => { const f = mix(10, 118, t), u = mix(8, 14, t); return { up: [m * .03, cos(u), -sin(u)], fore: [m * .02, cos(f), -sin(f)], thumb: [0, -sin(f), -cos(f)], elbow: [m * .2, 0, 1] }; }) }) },
    'triceps-kickback': { first: 'lift', hold: 1000, db: 1, only: 'R', yaw: -62, kg: [4], bench: [{ at: [.12, .56], turn: 180 }], pose: t => { const p = propped(78), a = mix(-6, 86, t); p.arms = { L: p.left, R: { up: down(swing(82, [0, 0, -1]), -1, .33), fore: down(swing(a, [0, 0, -1]), -1, .16), thumb: [0, -sin(a), cos(a)], elbow: [0, 1, 0], back: 10 } }; return p; } },
    // ---- calves and middle ----
    'calf-raise': { first: 'lift', hold: 1000, db: 2, yaw: 70, kg: [10, 10], balanced: true, crop: 1.02, over: t => mix(.055, .13, t), pose: (t, z) => {
      const pitch = mix(0, 36, t), a = FT.clone().setX(0).applyQuaternion(R.axis(V(1, 0, 0), pitch)).add(V(0, .02, .125)), dz = z - a.z, p = { hip: [0, a.y + Math.sqrt(reach(5) ** 2 - .0004 - dz * dz), z], lean: 1, legs: both(m => ({ ball: [m * .11, .02, .125], toe: 5, pitch, flat: true })) }, s = R.trunk(p).at([0, 0, 0]);
      return { ...p, arms: hang(.285, s.z + .02) }; } },
    'leg-raise': { first: 'lower', db: 0, yaw: 74, pose: t => ({ ...lieFloor, ...FLAT, legs: both(m => legAt(m * .07, (T1 + T2) * .99, mix(86, 24, t))), arms: palmsDown(-.02) }) },
    'dead-bug': { first: 'lower', db: 0, yaw: 66, swaps: true, pose: (t, z, side) => {
      const leg = (m, k) => { const a = mix(92, 14, k), b = mix(2, 14, k); return { ankle: [m * .09, LIE + T1 * sin(a) + T2 * sin(b), T1 * cos(a) + T2 * cos(b)], pitch: -(90 + b) + mix(4, 18, k), pole: [0, 1, -.1] }; };
      const ar = (m, k) => { const a = mix(0, 80, k); return { up: [m * .02, cos(a), -sin(a)], fore: [0, cos(a + 3), -sin(a + 3)], thumb: [0, -sin(a), -cos(a)], elbow: [m, 0, 0], curl: .12 }; };
      const on = m => m === side ? t : 0; return { ...lieFloor, ...FLAT, legs: both(m => leg(m, on(m))), arms: both(m => ar(m, on(-m))) }; } },
  };

  // Standing relaxed with the palms forward, for the muscle map
  const relaxed = () => ({ hip: [0, overAnkle(3, .05, .01), .01], lean: 0, legs: feet(.125, 5), arms: both(m => ({ up: [m * .27, -1, -.05], fore: [m * .3, -1, .1], thumb: [m * .8, 0, .6], elbow: [0, 0, -1], curl: .28 })) });

  // Solves one moment. Standing exercises are balanced: the hips move back or forward until the weight is over the middle of the feet.
  function at(id, t, side = 1) {
    const x = LIST[id]; let z = 0, p, s; const over = typeof x.over === 'function' ? x.over(t) : x.over ?? .055, load = () => s.dbs.map((d, i) => [(x.kg || [])[i] || 0, d.at]);
    const run = () => { p = x.pose(t, z, side); s = R.solve(p); s.dbs = p.dbs || (x.only ? [hold(s)[x.only === 'L' ? 0 : 1]] : x.db === 0 ? [] : hold(s)); };
    run();
    if (x.balanced) for (let i = 0; i < 12; i++) { z -= (R.balance(s, load()).z - over) * .9; run(); }
    s.pose = p; s.over = over; s.com = R.balance(s, load()); return s;
  }
  // Camera that keeps the whole movement in view, from any side
  const clouds = {}, cloud = (id, one) => {
    const key = id + (one ?? ''); if (clouds[key]) return clouds[key];
    const x = LIST[id], pts = [];
    for (const side of x.swaps ? [1, -1] : [1]) for (const t of one === undefined ? [0, .25, .5, .75, 1] : [one]) { const s = at(id, t, side); for (const b in s.o) if (!b.startsWith('finger')) pts.push([s.o[b], .09]); pts.push([V(0, .2, .0).applyQuaternion(s.headQ).add(s.o.head), .02]); for (const d of s.dbs) for (const e of [-1, 1]) pts.push([d.at.clone().addScaledVector(d.dir, e * .15), .08]); }
    for (const b of x.bench || []) { const a = rad(b.turn || 0), g = rad(b.angle || 0); for (const w of [-1, 1]) for (const [x, y, z] of [[.14, .4, .31], [.14, TOP + .8 * Math.sin(g), -.8 * Math.cos(g)], [.25, 0, -.75], [.2, 0, .33]]) pts.push([V(b.at[0] + z * Math.sin(a) + w * x * Math.cos(a), y, b.at[1] + z * Math.cos(a) - w * x * Math.sin(a)), .02]); }
    return clouds[key] = x.crop ? pts.filter(([p]) => p.y <= x.crop) : pts;
  };
  function framing(id, aspect, turn = 0, one) { // one: only that moment
    const x = LIST[id], yaw = rad(x.yaw + turn), tilt = x.pitch ?? 9, pitch = rad(tilt), pts = cloud(id, one), box = [1e9, -1e9, 1e9, -1e9];
    const rt = V(Math.cos(yaw), 0, -Math.sin(yaw)), up = V(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)), mid = V(0, 0, 0);
    for (const [p, r] of pts) { const a = p.dot(rt), b = p.dot(up); box[0] = Math.min(box[0], a - r); box[1] = Math.max(box[1], a + r); box[2] = Math.min(box[2], b - r); box[3] = Math.max(box[3], b + r); mid.add(p); }
    mid.multiplyScalar(1 / pts.length); const c = mid.clone().addScaledVector(rt, (box[0] + box[1]) / 2 - mid.dot(rt)).addScaledVector(up, (box[2] + box[3]) / 2 - mid.dot(up));
const to = rt.clone().cross(up), k = Math.tan(rad(12)); let dist = 0; // near things look bigger, so every point is checked
    for (const [p, r] of pts) { const q = p.clone().sub(c), z = q.dot(to); dist = Math.max(dist, z + (Math.abs(q.dot(up)) + r) / k, z + (Math.abs(q.dot(rt)) + r) / k / aspect); }
    return { c: c.toArray(), yaw: x.yaw + turn, pitch: tilt, dist: dist * 1.02 };
  }
  return { LIST, at, framing, relaxed };
})();
if (typeof module !== 'undefined') module.exports = Moves;
