/* 3D Timeline: the career as a model railway. Pictures: blender-studio/arkvital (timeline.py, pack_tl.py); train and cars: train.py.
   A "shot" is a sharp path-traced still laid over its own distance map and placed where its camera stood. All shots share one space,
   so the camera can fly between them: the old shot stays while the new one fades in on top. Train, cars, smoke and lights are live.
   The words come from the list further down the page (and so from its translation).
   RULE: the camera moves only when the visitor points, drags or clicks. Nothing follows the scroll. */
(() => {
  const $ = id => document.getElementById(id), stage = $('tl-stage'); if (!stage) return;
  const T = window.THREE, view = $('tl-view'), pins = $('tl-pins'), intro = $('tl-intro'), info = $('tl-info'), bar = $('tl-bar'), load = $('tl-load'), base = document.currentScript ? new URL('.', document.currentScript.src).href : 'assets/timeline/', V = '?v=1';
  const say = k => { const e = document.querySelector('#tl-ui [data-k="' + k + '"]'); return e ? e.textContent : k; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, step = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const giveUp = m => { stage.classList.add('tl-flat'); $('tl-loadt').textContent = m; };
  const STOPS = [...document.querySelectorAll('.tl-stop')].map(li => { const q = c => { const e = li.querySelector(c); return e ? e.textContent.trim() : ''; }; return { id: li.dataset.id, at: li.dataset.at.split(',').map(Number), n: li.dataset.n, park: +li.dataset.park || 0, from: +li.dataset.from, to: +li.dataset.to, lane: +li.dataset.lane || 0, pin: q('.tl-pin'), when: q('.tl-dates'), long: q('.tl-long'), short: q('.tl-short'), title: q('h3'), role: q('.tl-role'), big: q('.tl-big b'), unit: q('.tl-big span'), facts: [...li.querySelectorAll('li')].map(x => x.textContent), link: li.querySelector('a') }; });
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas: $('tl-gl'), antialias: true, powerPreference: 'high-performance' }); } catch (e) { giveUp(say('no3d')); return; }
  renderer.autoClear = false; renderer.setClearColor(0x1b2426, 1);
  const V3 = a => new T.Vector3(a[0], a[1], a[2]), web = a => new T.Vector3(a[0], a[2], -a[1]), KEEP = .965, camera = new T.PerspectiveCamera(), maxAni = renderer.capabilities.getMaxAnisotropy();
  let W = 1, H = 1, big = true, ready = false, now = 0, at = -1, day = 'day', fly = null, par = [0, 0], want = [0, 0], pan = 0, busy = true, raf = 0, moving = !calm, seen = true, train = null, traffic = null, fx = null;
  const shots = {}, eve = { value: 0 };

  /* ---------- pictures ---------- */
  const nap = ms => new Promise(r => setTimeout(r, ms));
  async function file(src) { for (let i = 0; ; i++) { try { const r = await fetch(base + src + V); if (r.ok) return r; if (r.status === 404 || i > 2) throw new Error(src + ' ' + r.status); } catch (e) { if (i > 2 || /404/.test(e.message)) throw e; } await nap(400 * (i + 1)); } }
  const bitmap = async src => createImageBitmap(await (await file(src)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  async function texture(name) { const t = new T.Texture(await bitmap('img/' + name + '.webp')); t.flipY = false; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = Math.min(8, maxAni); t.needsUpdate = true; renderer.initTexture(t); return t; }
  async function distance(name) {
    const b = await bitmap('img/' + name + '.png'), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, o = new Float32Array(c.width * c.height); for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 65535; return { w: c.width, h: c.height, d: o };
  }
  const VERT = 'varying vec3 P;void main(){P=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}';
  const FRAG = `varying vec3 P;uniform sampler2D a,b;uniform float k,show,soft;uniform vec3 O,R,U,F;uniform vec2 tn;
    void main(){vec3 d=P-O;vec2 q=vec2(dot(d,R),dot(d,U))/dot(d,F)/tn;vec2 v=vec2(q.x*.5+.5,.5-q.y*.5);v=clamp(v,.0004,.9996);
      float e=min(1.-abs(q.x),1.-abs(q.y));gl_FragColor=vec4(mix(texture2D(a,v).rgb,texture2D(b,v).rgb,k),show*mix(1.,smoothstep(0.,.25,e),soft));}`;
  function makeShot(name, c, near) {
    const O = V3(c.eye), R = V3(c.r), U = V3(c.u), F = new T.Vector3().crossVectors(U, R), ty = Math.tan(c.fov * Math.PI / 360), tx = ty * 16 / 9;
    const m = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: T.DoubleSide, transparent: true, uniforms: { a: { value: null }, b: { value: null }, k: { value: 0 }, show: { value: 1 }, soft: { value: 0 }, O: { value: O }, R: { value: R }, U: { value: U }, F: { value: F }, tn: { value: new T.Vector2(tx, ty) } } });
    const mesh = new T.Mesh(new T.BufferGeometry(), m); mesh.frustumCulled = false; const s = { name, O, tx, ty, q: new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(R, U, F.clone().negate())), mesh, u: m.uniforms, focus: 1.2, light: '', size: '' };
    s.shape = () => s.shaped = s.shaped || distance(name).then(D => {
      const nx = D.w - 1, ny = D.h - 1, pos = new Float32Array((nx + 1) * (ny + 1) * 3), idx = new Uint32Array(nx * ny * 6), p = new T.Vector3(), mid = []; let k = 0;
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const z = near / Math.max(D.d[j * D.w + i], near / 60); if (i > nx * .25 && i < nx * .6 && j > ny * .35 && j < ny * .75) mid.push(z); p.copy(F).addScaledVector(R, (i / nx * 2 - 1) * tx).addScaledVector(U, (1 - j / ny * 2) * ty).multiplyScalar(z).add(O); k = (j * (nx + 1) + i) * 3; pos[k] = p.x; pos[k + 1] = p.y; pos[k + 2] = p.z; }
      k = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1; idx[k++] = a + 1; }
      mesh.geometry.setAttribute('position', new T.BufferAttribute(pos, 3)); mesh.geometry.setIndex(new T.BufferAttribute(idx, 1)); mid.sort((x, y) => x - y); s.focus = mid[mid.length >> 1] || 2;
    }).catch(e => { s.shaped = null; throw e; });
    return s;
  }
  async function dress(s, light, size) {          // give a shot its picture; cross-fade when it already had one
    if (s.light === light && (s.size === size || s.size === 'l')) return; const id = s.job = (s.job || 0) + 1, t = await texture(s.name + '_' + light + (size === 'l' ? '' : '-s'));
    if (s.job !== id) { t.dispose(); return; } const old = s.u.a.value, soft = old && s.light !== light && !calm; s.light = light; s.size = size;
    const done = () => { s.u.a.value = s.u.b.value = t; s.u.k.value = 0; if (old && old !== t) old.dispose(); s.fade = null; wake(); };
    if (soft) { s.u.b.value = t; s.fade = { t0: 0, done }; wake(); } else done();
  }
  const undress = s => { if (s.u.a.value) s.u.a.value.dispose(); s.u.a.value = s.u.b.value = null; s.light = s.size = ''; s.job = (s.job || 0) + 1; s.fade = null; };
  const id = i => i < 0 ? 'over' : STOPS[i].id;

  /* ---------- where the camera is for a shot ---------- */
  function crop(s) { const a = W / H; let h = s.ty * KEEP, w = h * a; if (w > s.tx * KEEP) { w = s.tx * KEEP; h = w / a; } return { w, h, lim: s.tx * KEEP - w, up: 0 }; }
  function pose(i) { const s = shots[id(i)], c = crop(s), x = clamp(pan, -c.lim, c.lim); return { p: s.O.clone(), q: s.q.clone(), l: x - c.w, r: x + c.w, b: -c.h, t: c.h, f: s.focus }; }
  const mixPose = (a, b, k) => ({ p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k), l: a.l + (b.l - a.l) * k, r: a.r + (b.r - a.r) * k, b: a.b + (b.b - a.b) * k, t: a.t + (b.t - a.t) * k, f: a.f + (b.f - a.f) * k });
  function setCamera(s, amp) {
    const dx = par[0] * amp * s.f, dy = par[1] * amp * s.f * .6, n = .02; camera.position.copy(s.p).add(new T.Vector3(dx, dy, 0).applyQuaternion(s.q)); camera.quaternion.copy(s.q); camera.updateMatrixWorld();
    const ox = -dx / s.f, oy = -dy / s.f; camera.projectionMatrix.makePerspective((s.l + ox) * n, (s.r + ox) * n, (s.t + oy) * n, (s.b + oy) * n, n, 90); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  /* ---------- live models: the train and the cars ---------- */
  // clip = the stretches where a model may be seen: outside them it is inside a tunnel (or off the table)
  const LV = `attribute vec3 nrm;attribute vec4 col,mis;uniform float sc,run,md;varying vec4 c,g;varying vec3 n,w;varying float at;
    void main(){c=col;g=mis;n=mat3(modelMatrix)*nrm;vec3 l=position*sc;vec4 p=modelMatrix*vec4(l,1.);w=p.xyz;at=mix(run+l.x,w.x,md);p=viewMatrix*p;p.xyz*=1.-.014/length(p.xyz);gl_Position=projectionMatrix*p;}`;
  const CUT = 'uniform vec4 clip;bool hid(float a){return !((a>clip.x&&a<clip.y)||(a>clip.z&&a<clip.w));}';
  const LF = `varying vec4 c,g;varying vec3 n,w;varying float at;uniform float eve,show;${CUT}
    vec3 sky(vec3 r){vec3 d=mix(vec3(.86,.72,.55),vec3(.2,.42,.68),smoothstep(-.02,.75,r.y)),e=mix(vec3(.8,.36,.24),vec3(.05,.07,.2),smoothstep(-.02,.6,r.y)),gd=vec3(.17,.17,.12),ge=vec3(.05,.035,.03);float u=smoothstep(-.12,.03,r.y);return mix(mix(gd,d,u),mix(ge,e,u),eve);}
    void main(){if(hid(at))discard;vec3 N=normalize(n),V=normalize(cameraPosition-w);if(dot(N,V)<0.)N=normalize(N+V*(-dot(N,V)+.02));
      float q=floor(g.x*255.+.5),metal=step(128.,q),gloss=(q-128.*metal)/127.,ao=g.y;vec3 b=c.rgb*c.rgb,L=normalize(mix(vec3(-.62,.55,.5),vec3(-.4,.75,.5),eve)),R=reflect(-V,N);
      float nl=max(dot(N,L),0.),fr=pow(1.-max(dot(N,V),0.),5.);vec3 sun=mix(vec3(2.5,2.05,1.5),vec3(.6,.42,.3),eve),amb=mix(mix(vec3(.24,.22,.16),vec3(.6,.72,.86),N.y*.5+.5),mix(vec3(.1,.06,.05),vec3(.2,.19,.32),N.y*.5+.5),eve);
      vec3 o=b*(1.-metal*.85)*(amb*ao+sun*nl*mix(.55,1.,ao));vec3 spec=mix(vec3(.045+.5*fr*gloss),b*1.25+fr*.25,metal);o+=spec*sky(R)*mix(.45,1.,ao)*mix(.35,1.3,gloss);
      o+=sun*mix(vec3(.12),b,metal)*pow(max(dot(R,L),0.),mix(10.,160.,gloss))*mix(.4,5.,gloss)*ao;o=mix(o,b*mix(1.1,3.4,eve)*(.55+.45*c.a),step(.02,c.a));
      o=o*(1.+o*.09)/(1.+o*.62);gl_FragColor=vec4(pow(o,vec3(1./2.2)),show);}`;
  async function models() {
    if (!window.DecompressionStream) return null; const raw = await new Response((await file('live.bin')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))); let o = 4 + n; const M = {};
    head.forEach(h => { const g = new T.BufferGeometry(), set = (k, a, size, norm) => g.setAttribute(k, new T.BufferAttribute(a, size, norm)), v = h.v; set('position', new Int16Array(raw, o, v * 4), 4); o += v * 8; set('nrm', new Int8Array(raw, o, v * 4), 4, true); o += v * 4; set('col', new Uint8Array(raw, o, v * 4), 4, true); o += v * 4; set('mis', new Uint8Array(raw, o, v * 4), 4, true); o += v * 4; g.setIndex(new T.BufferAttribute(new Uint16Array(raw, o, h.i), 1)); o += (h.i + h.i % 2) * 2; M[h.name] = { g, sc: h.scale }; });
    return M;
  }
  const showU = { value: 1 };
  function model(m, clip, md) { const mat = new T.ShaderMaterial({ transparent: true, uniforms: { sc: { value: m.sc }, run: { value: 0 }, md: { value: md }, clip: { value: clip }, eve, show: showU }, vertexShader: LV, fragmentShader: LF }), o = new T.Mesh(m.g, mat); o.frustumCulled = false; return o; }
  function plane(l, w, frag, blend, clip, md, x0) {          // soft shadow under a model, or light in front of it
    const g = new T.PlaneGeometry(l, w).rotateX(-Math.PI / 2); g.translate(x0 || 0, 0, 0); const o = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: blend, uniforms: { eve, show: showU, clip: { value: clip }, run: { value: 0 }, md: { value: md } }, vertexShader: 'varying vec2 v;varying float at;uniform float run,md;void main(){v=uv*2.-1.;vec4 q=modelMatrix*vec4(position,1.);at=mix(run+position.x,q.x,md);vec4 p=viewMatrix*q;p.xyz*=1.-.011/length(p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec2 v;varying float at;uniform float show,eve;' + CUT + 'void main(){if(hid(at))discard;' + frag + '}' })); o.frustumCulled = false; return o;
  }
  const SHADE = 'vec2 q=smoothstep(1.,.5,abs(v));gl_FragColor=vec4(0.,0.,0.,mix(.62,.5,eve)*q.x*q.y*show);', BEAM = 'float x=v.x*.5+.5,e=smoothstep(1.,.0,abs(v.y)/(.16+.84*x));gl_FragColor=vec4(1.,.82,.5,1.)*e*e*pow(1.-x,1.4)*mix(.1,1.1,eve)*show;';
  function makeTrain(M, J) {
    const clip = new T.Vector4(J.open[0][0] - .005, J.open[0][1] + .012, J.open[1][0] - .012, J.open[1][1] + .035), kit = [['loco', .303, .064, .23], ['coach', .081, .058, .19], ['coach2', -.121, .058, .19], ['tail', -.323, .058, .19]], pts = J.path.map(V3), n = pts.length - 1;
    const pt = s => { const x = clamp(s / J.len, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)); return pts[i].clone().lerp(pts[i + 1], x - i); }, first = J.open[0][0] - .5, last = J.open[1][1] + .55;
    const cars = kit.map(([k, off, b, l]) => ({ off, b, m: model(M[k], clip, 0), sh: plane(l + .02, .085, SHADE, T.NormalBlending, clip, 0) })), beam = plane(.5, .2, BEAM, T.AdditiveBlending, clip, 0, .365);
    const put = s => { cars.forEach((c, i) => { const u = s + c.off, a = pt(u - c.b), b = pt(u + c.b), d = b.clone().sub(a), y = Math.atan2(-d.z, d.x), p = a.add(b).multiplyScalar(.5); for (const o of i ? [c.m, c.sh] : [c.m, c.sh, beam]) { o.position.copy(p); o.rotation.y = y; o.material.uniforms.run.value = u; } c.m.position.y += .0052; c.sh.position.y += .002; if (!i) beam.position.y += .004; }); const f = s + kit[0][1] + .117, h = pt(f); o.nose = f > clip.x && f < clip.y || f > clip.z && f < clip.w ? h : null; if (o.nose) h.y += .031; };
    const o = { s: first + .9, old: null, goal: null, parts: cars.map(c => c.sh).concat(cars.map(c => c.m), beam), put,
      tick(dt) { if (o.goal !== null) { const k = clamp((now - o.t0) / o.ms, 0, 1); o.s = o.s0 + (o.goal - o.s0) * (1 - Math.pow(1 - k, 3)); if (k >= 1) o.goal = null; } else if (moving && at < 0 && !fly) { o.s += dt * .00016; if (o.s > last) o.s = first; } },
      send(i) { const g = J.stops[STOPS[i].id] + STOPS[i].park; o.old = o.s; o.t0 = now; o.ms = calm ? 1 : 3400; const d = g - o.s; o.s0 = d > 0 && d < 1.5 ? o.s : g - 1.5; if (!moving) o.s0 = g; o.s = o.s0; o.goal = g; } };
    return o;
  }
  function makeTraffic(M, J) {
    const [x0, x1, z, y] = J.road, clip = new T.Vector4(x0 + .01, x1 - .02, 9, 9), L = x1 - x0 + .1, cars = Array.from({ length: 11 }, (_, i) => { const m = model(M['car' + i % 2], clip, 1), sh = plane(.055, .03, SHADE, T.NormalBlending, clip, 1), way = i % 3 ? 1 : -1; m.rotation.y = sh.rotation.y = way > 0 ? Math.PI : 0; return { m, sh, way, x: (i * .61803 + .1) % 1 * L, v: way > 0 ? .000062 : .000075 }; });
    [1, -1].forEach(w => { const g = cars.filter(c => c.way === w); g.forEach((c, i) => { c.x = (i + .35 * (i % 2)) / g.length * L; }); });
    const o = { parts: cars.map(c => c.sh).concat(cars.map(c => c.m)), tick(dt) { cars.forEach(c => { if (moving) c.x = (c.x + dt * c.v) % L; const x = c.way > 0 ? x0 - .05 + c.x : x1 + .05 - c.x; c.m.position.set(x, y, z + c.way * .014); c.sh.position.set(x, y + .0005, z + c.way * .014); }); } }; o.tick(0); return o;
  }
  /* smoke from the toy factory, the train's headlamp, the glow of the Future gate */
  function makeFx(J) {
    const N = J.smoke.length * 11, mk = (n, blend) => { const g = new T.BufferGeometry(); ['position', 'c'].forEach((k, i) => g.setAttribute(k, new T.BufferAttribute(new Float32Array(n * (3 + i)), 3 + i))); g.setAttribute('z', new T.BufferAttribute(new Float32Array(n), 1)); const u = { show: showU, h: { value: 1 } }, p = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: blend, uniforms: u, vertexShader: 'attribute vec4 c;attribute float z;varying vec4 k;uniform float h;void main(){k=c;vec4 p=modelViewMatrix*vec4(position,1.);float d=-p.z;p.xyz*=1.-.03/length(p.xyz);gl_Position=projectionMatrix*p;gl_PointSize=z*h*projectionMatrix[1][1]/d;}', fragmentShader: 'varying vec4 k;uniform float show;void main(){float d=length(gl_PointCoord*2.-1.);gl_FragColor=vec4(k.rgb,k.a*pow(max(0.,1.-d),1.7)*show);}' })); p.frustumCulled = false; p.u = u; return p; }, a = mk(N, T.NormalBlending), b = mk(2, T.AdditiveBlending); let t = 0;
    return { parts: [a, b], tick(dt) {
      if (moving) t += dt; const e = eve.value, P = a.geometry.attributes, h = H * renderer.getPixelRatio(); a.u.h.value = b.u.h.value = h; a.visible = !calm;
      for (let i = 0; i < N; i++) { const s = J.smoke[i % J.smoke.length], k = (t / 6500 + i / N * 1.0 + (i % 2) * .043) % 1, w = i * 2.4; P.position.setXYZ(i, s[0] + k * .11 + Math.sin(w + k * 5) * .009 * k, s[1] + k * .19, s[2] - k * .03 + Math.cos(w) * .012 * k); P.z.setX(i, .024 + k * .075); const g = 1 - e * .62; P.c.setXYZW(i, .97 * g, .95 * g, .93 * g, .5 * Math.min(1, k * 7) * (1 - k) * (1 - k)); }
      const Q = b.geometry.attributes, n = train && train.nose; Q.position.setXYZ(0, ...(n ? [n.x, n.y, n.z] : [0, -9, 0])); Q.z.setX(0, .07 + .09 * e); Q.c.setXYZW(0, 1, .86, .58, n ? .35 + .5 * e : 0); Q.position.setXYZ(1, ...J.gate); const pu = .5 + .5 * Math.sin(t / 900); Q.z.setX(1, .36 + .05 * pu); Q.c.setXYZW(1, .35, 1, .82, (.1 + .1 * pu) * (.7 + .7 * e));
      [P, Q].forEach(x => ['position', 'z', 'c'].forEach(k => { x[k].needsUpdate = true; }));
    } };
  }

  /* ---------- drawing ---------- */
  const scene = new T.Scene();
  function pass(s, show, soft, where) {
    while (scene.children.length) scene.remove(scene.children[0]); s.u.show.value = show; s.u.soft.value = soft; showU.value = show; s.mesh.renderOrder = 0; scene.add(s.mesh); let n = 1; const add = o => { o.renderOrder = n++; scene.add(o); };
    if (traffic) traffic.parts.forEach(add); if (train) { train.put(where); train.parts.forEach(add); } if (fx) { fx.tick(0); fx.parts.forEach(add); } renderer.render(scene, camera);
  }
  function draw(t) {
    raf = 0; if (!ready) return; const dt = Math.min(60, t - now || 16); now = t; let more = moving && !!train;
    for (let i = 0; i < 2; i++) { const d = want[i] - par[i]; if (Math.abs(d) > .002) { par[i] += d * (1 - Math.pow(.9, dt / 16.7)); more = true; } else par[i] = want[i]; }
    Object.values(shots).forEach(s => { if (!s.fade) return; s.fade.t0 = s.fade.t0 || t; const k = clamp((t - s.fade.t0) / 650, 0, 1); s.u.k.value = k; if (k >= 1) s.fade.done(); more = true; });
    const to = day === 'eve' ? 1 : 0; if (Math.abs(eve.value - to) > .01) { eve.value += (to - eve.value) * .1; more = true; } else eve.value = to;
    if (train) { train.tick(dt); more = more || train.goal !== null; } if (traffic) traffic.tick(dt); if (fx) fx.tick(dt); renderer.clear(); const run = train ? train.s : 0;
    if (fly) {
      fly.t0 = fly.t0 || t; const k = clamp((t - fly.t0) / fly.ms, 0, 1), e = ease(k); setCamera(mixPose(fly.from, fly.to, e), .03 * (1 - Math.sin(Math.PI * k) * .7)); pass(fly.old, 1, 0, train && train.old !== null ? train.old : run); const s = step(.3, .82, e); if (s > 0) { renderer.clearDepth(); pass(fly.next, s, 1 - step(.8, 1, e), run); } more = true; if (k >= 1) { const d = fly.done; fly = null; if (train) train.old = null; d(); }
    } else { setCamera(pose(at), .03); pass(shots[id(at)], 1, 0, run); }
    placePins(); if (more) wake();
  }
  function wake() { if (!raf && !document.hidden && seen) raf = requestAnimationFrame(draw); }

  /* ---------- pins and the bar of years ---------- */
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; }, tmp = new T.Vector3(); let P = [];
  function build() {
    P = STOPS.map((s, i) => { const b = el('button'), l = el('span', '', s.pin); b.type = 'button'; b.append(el('i', '', s.n)); if (s.short) l.append(el('small', '', s.short)); b.append(l); b.setAttribute('aria-label', [s.pin, s.when, s.long].filter(Boolean).join(', ')); b.onclick = () => go(i); pins.append(b); return { b, p: web(s.at) }; });
    const a = 2010.6, z = 2029.9, pc = v => (v - a) / (z - a) * 100;
    STOPS.forEach((s, i) => { const b = el('button', s.lane ? 'low' : s.to - s.from < 1 ? 'slim' : ''), r = Math.min(s.to || z, z); b.type = 'button'; b.style.left = pc(s.from) + '%'; b.style.width = 'calc(' + (pc(r) - pc(s.from)) + '% - 2px)'; b.append(el('b', '', s.pin), el('small', '', s.short)); b.title = [s.pin, s.when, s.long].filter(Boolean).join(' · '); b.setAttribute('aria-label', b.title); b.dataset.i = i; b.onclick = () => go(i); bar.append(b); });
  }
  function placePins() {
    const hide = at >= 0 || !!fly; pins.classList.toggle('off', hide); if (hide) return; const w = pins.clientWidth, h = pins.clientHeight, put = [];
    P.forEach(o => { tmp.copy(o.p).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); if (Math.abs(tmp.x) > 1.02 || Math.abs(tmp.y) > 1.02) { o.b.style.visibility = 'hidden'; return; } o.b.style.visibility = ''; o.w = o.w || o.b.offsetWidth; o.h = o.h || o.b.offsetHeight; put.push([o, clamp((tmp.x + 1) / 2 * w - o.w / 2, 6, w - o.w - 6), clamp((1 - tmp.y) / 2 * h - o.h, W < 700 ? 60 : 6, h - o.h - 6)]); });
    if (W > 760) { const ix = intro.offsetLeft, iw = ix + intro.offsetWidth, ih = intro.offsetTop + intro.offsetHeight; put.forEach(a => { if (a[1] < iw + 6 && a[1] + a[0].w > ix && a[2] < ih + 6) a[2] = ih + 6; }); }
    put.sort((a, b) => a[2] - b[2]); put.forEach((a, i) => { for (let r = 0; r < 4; r++) for (const c of put.slice(0, i)) if (Math.abs(a[1] + a[0].w / 2 - c[1] - c[0].w / 2) < (a[0].w + c[0].w) / 2 + 5 && Math.abs(a[2] - c[2]) < a[0].h + 5) a[2] = c[2] + a[0].h + 5; a[0].b.style.transform = `translate(${a[1].toFixed(1)}px,${a[2].toFixed(1)}px)`; });
  }

  /* ---------- going places ---------- */
  async function go(i, quiet) {
    if (busy || i === at) return; busy = true; const s = shots[id(i)], from = pose(at), old = shots[id(at)]; info.classList.add('off'); intro.classList.add('off');
    try {
      await Promise.all([s.shape(), dress(s, day, 's')]); const sharp = dress(s, day, big ? 'l' : 's').catch(() => {}); if (train) i >= 0 ? train.send(i) : (train.old = null, train.goal = null); pan = i >= 0 ? -.2 * s.tx : 0;
      await new Promise(done => { fly = { old, next: s, from, to: pose(i), ms: calm ? 1 : 1500, done }; wake(); }); at = i; if (i >= 0) await sharp; Object.values(shots).forEach(x => { if (x.size === 'l' && x !== s && x !== shots.over) undress(x); });
    } catch (e) { console.error(e); if (train) train.old = null; } finally { busy = false; words(quiet); wake(); }
    const h = at < 0 ? location.pathname + location.search : '#stop-' + STOPS[at].id.slice(1); history.replaceState(null, '', h);
    if (at >= 0) for (const n of [at + 1, at - 1]) if (STOPS[n]) { const x = shots[STOPS[n].id]; x.shape().then(() => dress(x, day, 's')).catch(() => {}); }
  }
  function words(quiet) {
    const s = STOPS[at], q = c => info.querySelector(c); intro.classList.toggle('off', at >= 0); info.classList.toggle('off', at < 0); bar.querySelectorAll('button').forEach(b => { +b.dataset.i === at ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); }); if (at < 0) return;
    q('.when-d').textContent = s.when; q('.long').textContent = s.long; q('.long').hidden = !s.long; q('h2').textContent = s.title; q('.role').textContent = s.role; q('.big').textContent = s.big; q('.unit').textContent = s.unit; q('ul').textContent = ''; s.facts.forEach(f => q('ul').append(el('li', '', f)));
    const k = $('tl-link'); k.hidden = !s.link; if (s.link) { k.href = s.link.href; k.textContent = s.link.textContent; if (s.link.target) { k.target = s.link.target; k.rel = 'noopener'; } else k.removeAttribute('target'); }
    info.scrollTop = 0; $('tl-prev').disabled = at === 0; $('tl-out').hidden = at === STOPS.length - 1; $('tl-next').textContent = at === STOPS.length - 1 ? say('finish') : say('next'); if (!quiet) q('h2').focus({ preventScroll: true });
  }

  /* ---------- opening ---------- */
  async function open() {
    const line = load.querySelector('i'); let n = 0; const tick = p => p.then(v => { line.style.width = Math.round(100 * ++n / 3) + '%'; return v; });
    try {
      const J = await tick(file('scene.json').then(r => r.json())); Object.entries(J.shots).forEach(([k, c]) => { shots[k] = makeShot('tl_' + k, c, J.near); }); await Promise.all([tick(shots.over.shape()), tick(dress(shots.over, day, 's'))]);
      ready = true; busy = false; build(); resize(); words(); wake(); load.classList.add('off');
      models().then(M => { if (!M) return; train = makeTrain(M, J); traffic = makeTraffic(M, J); fx = makeFx(J); wake(); }).catch(e => console.warn('no train', e));
      if (big) dress(shots.over, day, 'l').catch(() => {}); const a = asked(); if (a >= 0) go(a, true);
    } catch (e) { console.error(e); giveUp(say('failed')); }
  }
  const asked = () => { const m = /^#stop-(\d+)$/.exec(location.hash); return m ? STOPS.findIndex(s => s.id === 's' + m[1]) : -1; };

  /* ---------- hands ---------- */
  function resize() { W = view.clientWidth || 1; H = view.clientHeight || 1; const d = Math.min(2, devicePixelRatio || 1); big = Math.max(W, H * 16 / 9) * d > 1500; renderer.setPixelRatio(d); renderer.setSize(W, H, false); P.forEach(p => { p.w = p.h = 0; }); wake(); }
  new ResizeObserver(resize).observe(view); document.addEventListener('visibilitychange', wake); new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; wake(); }).observe(stage);
  let grab = null;
  view.addEventListener('pointerdown', e => { if (fly || busy) return; grab = { x: e.clientX, pan }; view.setPointerCapture(e.pointerId); view.classList.add('drag'); });
  view.addEventListener('pointermove', e => {
    if (grab && !fly) { const c = crop(shots[id(at)]); pan = clamp(grab.pan - (e.clientX - grab.x) / W * 2 * c.w, -c.lim, c.lim); wake(); return; }
    if (e.pointerType === 'mouse' && !calm) { const r = view.getBoundingClientRect(); want = [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; wake(); }
  });
  const letGo = () => { grab = null; view.classList.remove('drag'); }; view.addEventListener('pointerup', letGo); view.addEventListener('pointercancel', letGo); view.addEventListener('pointerleave', () => { if (!grab) { want = [0, 0]; wake(); } });
  $('tl-tour').onclick = () => go(0); $('tl-next').onclick = () => go(at === STOPS.length - 1 ? -1 : at + 1); $('tl-prev').onclick = () => at > 0 && go(at - 1); $('tl-out').onclick = () => go(-1);
  const still = () => { $('tl-pause').textContent = say(moving ? 'stop' : 'start'); }; still(); $('tl-pause').onclick = () => { moving = !moving; still(); wake(); };
  $('tl-day').onclick = () => { if (!ready || busy) return; day = day === 'day' ? 'eve' : 'day'; $('tl-day').textContent = say(day === 'day' ? 'evening' : 'daylight'); const s = shots[id(at)]; dress(s, day, big ? 'l' : 's').catch(console.error); if (at >= 0) dress(shots.over, day, 's').catch(console.error); wake(); };
  addEventListener('keydown', e => { if (!ready || at < 0 || !seen || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') go(-1); else if (e.key === 'ArrowRight') $('tl-next').click(); else if (e.key === 'ArrowLeft') $('tl-prev').click(); });
  addEventListener('hashchange', () => { const a = asked(); if (a >= 0) go(a); });
  document.querySelectorAll('.tl-stop [data-go]').forEach((b, i) => { b.hidden = false; b.onclick = () => { stage.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); go(i); }; });
  window.__tl = { get state() { return { at, busy, fly: !!fly, ready, train: !!train, s: train && train.s, goal: train && train.goal, sizes: Object.values(shots).filter(s => s.size).map(s => s.name + ':' + s.light + ':' + s.size) }; }, set run(v) { train.s = v; wake(); } };
  resize(); open();
})();
