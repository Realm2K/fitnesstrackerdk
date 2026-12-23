// Draws the body, bench and dumbbells. One renderer is shared by the whole app.
const Stage3D = (() => {
  const T = THREE, bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const LOOK = { skin: '#d8b592', shorts: '#26303f', shoes: '#1d4f91', sole: '#f4f1ea', hair: '#4a3526', iron: '#2b2c30', bar: '#b9bcc2', pad: '#23262d', frame: '#8f949c', floor: '#e9dcc0' };
  function bodyGeometry() {
    const g = new T.BufferGeometry(), a = (n, arr, size, norm) => g.setAttribute(n, new T.BufferAttribute(arr, size, norm));
    const pos = new Int16Array(bytes(BODY.pos).buffer), p = new Float32Array(pos.length); for (let i = 0; i < p.length; i++) p[i] = pos[i] / 10000;
    a('position', p, 3); const nor = new Int8Array(bytes(BODY.nor).buffer), n4 = new Float32Array(nor.length); for (let i = 0; i < nor.length; i++) n4[i] = nor[i] / 127; a('normal', n4, 3);
    a('uv', new Uint16Array(bytes(BODY.uv).buffer), 2, true);
    a('skinIndex', bytes(BODY.si), 4); a('skinWeight', bytes(BODY.sw), 4, true);
    const idx = new Uint16Array(bytes(BODY.idx).buffer), part = bytes(BODY.part), by = [[], [], [], [], [], []]; for (let i = 0; i < idx.length; i += 3) by[part[idx[i]]].push(idx[i], idx[i + 1], idx[i + 2]);
    const all = new Uint16Array(idx.length); let o = 0; by.forEach((l, k) => { all.set(l, o); g.addGroup(o, l.length, k); o += l.length; });
    g.setIndex(new T.BufferAttribute(all, 1)); return g;
  }
  const mat = (c, r = .8, m = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const iron = mat(LOOK.iron, .55, .35), chrome = mat(LOOK.bar, .3, .8), pad = mat(LOOK.pad, .75), frame = mat(LOOK.frame, .4, .6);
  // Paints small things on a material without a picture, from where each point sits on the body at rest (p, left and right alike)
  const painted = (m, code) => { m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <color_fragment>', '#include <color_fragment>\nvec3 p = vec3(abs(vRest.x), vRest.yz);\n' + code); }; m.customProgramCacheKey = () => code; return m; };
  const EYE = 'float e = length(p.xy - vec2(.0294, 1.6402)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.012), vec3(.13, .07, .035), smoothstep(.0022, .0030, e)), 1. - smoothstep(.0056, .0066, e));';
  const FACE = `if (p.z > .09 && p.y > 1.5) {
    float b = (p.x - .030) / .019, w = .0034 - .0014 * max(b, 0.), y = p.y - (1.6585 - .0035 * b * b); // eyebrows
    float brow = (1. - smoothstep(w * .5, w, abs(y))) * (1. - smoothstep(.8, 1.05, abs(b)));
    float l = p.x / .025, lip = (1. - smoothstep(.6, 1., l * l + pow((p.y - 1.5715) / .0085, 2.)));
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.95, .74, .70), lip * .8), vec3(.085, .045, .026), brow * .75); }`;
  const shadow = o => { o.traverse(x => { x.castShadow = x.receiveShadow = true; }); return o; };
  // Dumbbells and benches are built once and used again: a new shape for every exercise would stay in the phone's memory
  const kept = {}, once = (name, build) => (kept[name] = kept[name] || build()).clone();
  // Adjustable dumbbell, 34 cm long, handle along x
  const dumbbell = () => once('dumbbell', () => {
    const g = new T.Group(), cyl = (r, l, x, m, seg = 28) => { const c = new T.Mesh(new T.CylinderGeometry(r, r, l, seg), m); c.rotation.z = Math.PI / 2; c.position.x = x; g.add(c); };
    cyl(.0145, .34, 0, chrome);
    for (const s of [-1, 1]) { cyl(.022, .012, s * .066, chrome); cyl(.078, .026, s * .087, iron, 40); cyl(.078, .026, s * .115, iron, 40); cyl(.058, .02, s * .139, iron, 36); cyl(.026, .016, s * .158, chrome, 6); }
    return shadow(g);
  });
  const box = (w, h, d, m, r = .02) => { const s = new T.Shape(), x = w / 2 - r, y = d / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, 1.5 * Math.PI); s.absarc(x, -y, r, 1.5 * Math.PI, 2 * Math.PI); const b = Math.min(.012, h / 3), g = new T.ExtrudeGeometry(s, { depth: h - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 6 }); g.translate(0, 0, -(h - 2 * b) / 2); g.rotateX(Math.PI / 2); return new T.Mesh(g, m); };
  /* bench: { at: [x, z] of the hinge between seat and back, turn, angle of the back (0 = flat), seat: tilt } The back runs towards -z. */
  const TOP = .44;
  const benchAt = angle => once('bench ' + angle, () => {
    const g = new T.Group(), leg = (z, w) => { const f = box(w, .04, .06, frame, .012); f.position.set(0, .02, z); g.add(f); };
    const seat = box(.28, .06, .3, pad, .04); seat.position.set(0, TOP - .03, .16); g.add(seat);
    const back = new T.Group(), bp = box(.28, .06, .8, pad, .04); bp.position.set(0, -.03, -.405); back.add(bp); back.position.set(0, TOP, 0); back.rotation.x = T.MathUtils.degToRad(angle); g.add(back);
    const post = (z0, y0, z1, y1, w = .05) => { const l = Math.hypot(z1 - z0, y1 - y0), m = box(w, .04, l, frame, .01); m.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2); m.rotation.x = -Math.atan2(y1 - y0, z1 - z0); g.add(m); };
    leg(.3, .4); leg(-.72, .5); post(-.74, .045, .3, .045, .06); post(.24, .05, .2, TOP - .07); post(-.05, .05, -.02, TOP - .07);
    const a = T.MathUtils.degToRad(angle), rz = -.5 * Math.cos(a) - .055 * Math.sin(a), ry = TOP + .5 * Math.sin(a) - .055 * Math.cos(a); post(-.6, .05, rz, ry);
    return shadow(g);
  });
  const bench = b => { const g = benchAt(b.angle || 0); g.position.set(b.at[0], 0, b.at[1]); g.rotation.y = T.MathUtils.degToRad(b.turn || 0); return g; };
  class View {
    constructor(canvas, keep = false) {
      this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: keep }); this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap;
      const s = this.s = new T.Scene(); s.add(new T.HemisphereLight('#ffffff', '#c9b28a', 1.55));
      const key = this.key = new T.DirectionalLight('#fff6e8', 2.3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.7, bottom: -1.2, near: .5, far: 9 }); key.shadow.radius = 5; key.shadow.normalBias = .03; key.shadow.bias = -.0006; s.add(key, key.target);
      const rim = this.rim = new T.DirectionalLight('#dbe8ff', 1.1); s.add(rim, rim.target);
      const fl = this.floor = new T.Mesh(new T.PlaneGeometry(12, 12), new T.ShadowMaterial({ opacity: .2, color: '#4a3510' })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; s.add(fl);
      this.cam = new T.PerspectiveCamera(24, 1, .1, 40); this.checkShadows();
      const g = bodyGeometry(); this.skin = painted(mat(LOOK.skin, .72), FACE); this.mats = [this.skin, mat(LOOK.shorts, .9), mat(LOOK.shoes, .7), painted(mat('#f3eee6', .35), EYE), mat(LOOK.hair, .95), mat(LOOK.sole, .8)]; this.mats[1].side = this.mats[2].side = T.DoubleSide;
      const bones = BODY.bones.map(() => { const b = new T.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
      this.body = new T.SkinnedMesh(g, this.mats); this.body.frustumCulled = false; this.body.castShadow = this.body.receiveShadow = true;
      this.sk = new T.Skeleton(bones, bones.map(() => new T.Matrix4())); this.body.bind(this.sk, new T.Matrix4()); s.add(this.body); this.m = new Float32Array(BODY.bones.length * 16);
      this.props = new T.Group(); s.add(this.props); this.db = [];
    }
    // Some graphics chips can't do soft shadows and then draw everything as if it was in the shade. An empty floor
    // must come out clear: if it doesn't, use the plain kind of shadow, and if that fails too, none.
    checkShadows() {
      const { r, s, cam, key, floor, body, props } = this, seen = floor.visible, hide = v => { if (body) body.visible = props.visible = v; }, gl = r.getContext(), px = new Uint8Array(4), shaded = () => { r.render(s, cam); gl.readPixels(8, 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[3] > 0; };
      const again = () => { if (key.shadow.map) key.shadow.map.dispose(); key.shadow.map = null; floor.material.needsUpdate = true; };
      hide(false); floor.visible = true; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; again();
      r.setPixelRatio(1); r.setSize(16, 16, false); cam.aspect = 1; cam.updateProjectionMatrix(); key.position.set(0, 3, .5); cam.position.set(0, 5, 0); cam.lookAt(0, 0, 0); this.shadows = 'soft';
      if (Stage3D.plain || shaded()) { this.shadows = 'plain'; r.shadowMap.type = 0; again(); } // 0 is BasicShadowMap
      if (this.shadows === 'plain' && shaded()) { this.shadows = 'none'; r.shadowMap.enabled = false; again(); }
      hide(true); floor.visible = seen;
    }
    // Shows the body as a muscle map. colors: { chest: '#...', ... }; null brings the skin back.
    muscles(colors, base = '#efe5d2') {
      if (!colors) { this.body.material = this.mats; return; }
      const src = View.atlas; if (!src) return; const { d, w } = src; this.mc = this.mc || Object.assign(document.createElement('canvas'), { width: w, height: w });
      const x = this.mc.getContext('2d'), im = x.createImageData(w, w), o = im.data, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), pal = MUSCLES3D.groups.map(g => rgb(colors[g] || base));
      for (let i = 0; i < d.length; i += 4) { const c = pal[d[i] >> 4], k = d[i + 1] / 200; o[i] = c[0] * k; o[i + 1] = c[1] * k; o[i + 2] = c[2] * k; o[i + 3] = 255; }
      x.putImageData(im, 0, 0);
      if (!this.mt) {
        const tex = (c, srgb) => { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
        const n = w / 2, h = Object.assign(document.createElement('canvas'), { width: n, height: n }), hx = h.getContext('2d'), hi = hx.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4, i = (y * 2 * w + x * 2) * 4; hi.data[o] = hi.data[o + 1] = hi.data[o + 2] = (d[i + 2] + d[i + 6] + d[i + w * 4 + 2] + d[i + w * 4 + 6]) / 4; hi.data[o + 3] = 255; } hx.putImageData(hi, 0, 0);
        this.mt = tex(this.mc, true); const bump = tex(h), m = c => new T.MeshStandardMaterial({ map: this.mt, bumpMap: bump, bumpScale: 3, roughness: .62, color: c }), plain = c => mat(c, .75);
        this.mm = [m('#ffffff'), m('#f4f1ec'), plain('#d9ccb4'), plain('#efe5d2'), plain('#cdbd9f'), plain('#c9bb9f')]; this.mm[1].side = T.DoubleSide;
      }
      this.mt.needsUpdate = true; this.body.material = this.mm;
    }
    setup(ex) { this.floor.visible = !ex.map; this.props.clear(); this.db = []; for (const b of ex.bench || []) this.props.add(bench(b)); for (let i = 0; i < (ex.db ?? 2); i++) { const d = dumbbell(); this.db.push(d); this.props.add(d); } }
    pose(s, dbs) { Rig.matrices(s, this.m); this.sk.bones.forEach((b, i) => b.matrixWorld.fromArray(this.m, i * 16)); dbs.forEach((d, i) => { this.db[i].position.copy(d.at); this.db[i].quaternion.setFromUnitVectors(Rig.V(1, 0, 0), d.dir); }); }
    look(c, yaw, pitch, dist) { const y = Rig.rad(yaw), p = Rig.rad(pitch); this.cam.position.set(c[0] + Math.sin(y) * Math.cos(p) * dist, c[1] + Math.sin(p) * dist, c[2] + Math.cos(y) * Math.cos(p) * dist); this.cam.lookAt(...c);
      const l = (o, a, h, d) => { o.position.set(c[0] + Math.sin(y + a) * d, h, c[2] + Math.cos(y + a) * d); o.target.position.set(c[0], .6, c[2]); }; l(this.key, -.65, 4, 2.6); l(this.rim, 2.5, 2.4, 3); }
    aspect(a) { this.cam.aspect = a; this.cam.updateProjectionMatrix(); }
    size(w, h, px = 1) { this.r.setPixelRatio(px); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    draw() { this.r.render(this.s, this.cam); }
    // Two pictures next to each other, seen from yaw a and yaw b
    pair(w, h, c, a, b, pitch, dist) { this.cam.aspect = w / 2 / h; this.cam.updateProjectionMatrix(); this.r.setScissorTest(true); [a, b].forEach((y, i) => { this.r.setViewport(i * w / 2, 0, w / 2, h); this.r.setScissor(i * w / 2, 0, w / 2, h); this.look(c, y, pitch, dist); this.draw(); }); this.r.setScissorTest(false); this.r.setViewport(0, 0, w, h); }
  }
  // Reads the muscle picture once; the muscle map needs it before the first draw
  const atlas = () => View.atlas ? Promise.resolve(View.atlas) : new Promise((ok, no) => { const i = new Image(); i.onload = () => { const w = i.width, c = Object.assign(document.createElement('canvas'), { width: w, height: w }), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); ok(View.atlas = { d: x.getImageData(0, 0, w, w).data, w }); }; i.onerror = no; i.src = MUSCLES3D.png; });
  return { View, LOOK, TOP, atlas };
})();
