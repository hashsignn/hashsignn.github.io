// The sky: small four-dimensional shapes drawn as lines of light (plain WebGL, no libraries).
// Shapes live in 4D, are turned by a 4x4 rotation, then projected down to the screen.
{
const cv = document.getElementById('sky');
const gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
const calm = matchMedia('(prefers-reduced-motion:reduce)');
if (gl) start();

function start() {
  const TAU = Math.PI * 2, { cos, sin, hypot, min, max, floor } = Math;
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* ---------- shapes: each vertex is x, y, z, w and t (place in the colour ramp) ---------- */
  const mesh = {};
  function make(name, build) {
    const v = [], ix = []; let n = 0;
    build((pts) => { pts.forEach((p, i) => { v.push(...p); if (i) ix.push(n + i - 1, n + i); }); n += pts.length; });
    const vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    mesh[name] = { vb, ib, n: ix.length };
  }
  const loop = (k, f) => Array.from({ length: k + 1 }, (_, i) => f(i / k * TAU));
  // Hopf fibration: circles filling the 4D sphere, nested as tori
  const hopf = (rings, fibres, seg) => (add) => {
    for (let r = 0; r < rings; r++) for (let f = 0; f < fibres; f++) {
      const e = .36 + .68 * r / max(1, rings - 1), a = f / fibres * TAU;
      add(loop(seg, (s) => [cos(e) * cos(s + a), cos(e) * sin(s + a), sin(e) * cos(s), sin(e) * sin(s), r / rings]));
    }
  };
  // winding curves on the flat torus
  const torus = (curves, seg) => (add) => {
    for (let c = 0; c < curves; c++) { const u = c / curves * TAU; add(loop(seg, (s) => [.707 * cos(u + s), .707 * sin(u + s), .707 * cos(u - 2 * s), .707 * sin(u - 2 * s), .5 + .5 * sin(u)])); }
  };
  const ball = (n, seg, ring) => (add) => {
    for (let i = 0; i < n; i++) {
      const z = 2 * rnd() - 1, a = rnd() * TAU, q = Math.sqrt(1 - z * z), u = [q * cos(a), q * sin(a), z];
      const h = Math.abs(z) < .9 ? [0, 0, 1] : [1, 0, 0], x = cross(u, h), l = hypot(...x), b = x.map((k) => k / l), c = cross(u, b);
      add(loop(seg, (s) => [0, 1, 2].map((k) => .9 * (cos(s) * b[k] + sin(s) * c[k])).concat(0, i / n)));
    }
    if (ring) for (let i = 0; i < 12; i++) { const r = 1.28 + i * .034; add(loop(seg, (s) => [r * cos(s), .22 * r * sin(s), r * sin(s), 0, 1])); }
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // strange attractors: one endless line
  const chaos = (f, p, dt, skip, n, step) => (add) => {
    const pts = []; let lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    for (let i = 0; i < skip + n * step; i++) {
      const d = f(...p), m = p.map((k, j) => k + d[j] * dt / 2), e = f(...m); p = p.map((k, j) => k + e[j] * dt);
      if (i >= skip && (i - skip) % step === 0) { pts.push(p); lo = lo.map((k, j) => min(k, p[j])); hi = hi.map((k, j) => max(k, p[j])); }
    }
    const s = 1.9 / max(...hi.map((k, j) => k - lo[j]));
    add(pts.map((q, i) => q.map((k, j) => (k - (lo[j] + hi[j]) / 2) * s).concat(0, i / pts.length)));
  };
  const halvorsen = (x, y, z) => [-1.4 * x - 4 * y - 4 * z - y * y, -1.4 * y - 4 * z - 4 * x - z * z, -1.4 * z - 4 * x - 4 * y - x * x];
  const aizawa = (x, y, z) => [(z - .7) * x - 3.5 * y, 3.5 * x + (z - .7) * y, .6 + .95 * z - z * z * z / 3 - (x * x + y * y) * (1 + .25 * z) + .1 * z * x * x * x];
  const tesseract = (add) => {
    const c = Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].map((b) => (i >> b & 1 ? .5 : -.5)));
    for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) if (!(i >> b & 1)) for (const o of [0, .03, -.03]) add([c[i], c[i | 1 << b]].map((q) => q.map((k) => k * (1 + o)).concat(b / 4)));
  };
  make('hopfL', hopf(7, 64, 110)); make('hopf2', hopf(4, 30, 60)); make('hopf', hopf(3, 20, 36));
  make('torusL', torus(72, 260)); make('torus', torus(26, 110));
  make('sphere', ball(44, 60)); make('planet', ball(24, 56, true));
  make('chaos', chaos(halvorsen, [-1.5, .1, .1], .008, 1500, 3000, 2)); make('bell', chaos(aizawa, [.1, 0, 0], .012, 800, 3000, 2)); make('cube', tesseract);

  /* ---------- programs ---------- */
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, 'precision mediump float;' + fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); gl.attachShader(p, o); }
    gl.linkProgram(p); return new Proxy({ p }, { get: (o, k) => k in o ? o[k] : (o[k] = k[0] === 'u' ? gl.getUniformLocation(p, k) : gl.getAttribLocation(p, k)) });
  };
  const line = prog(`attribute vec4 aP;attribute float aT;uniform mat4 uR;uniform vec3 uC;uniform vec2 uV;uniform float uK,uQ;varying float vT,vD;
    void main(){vec4 q=uR*aP;vec3 p=q.xyz/(1.-uK*q.w);float l=length(p);p*=(1.+uQ)/(1.+uQ*l);p*=mix(1.,.86,step(.01,uK));
    vD=.5+.5*clamp(p.z,-1.,1.);vT=uK>0.?mix(aT,.5+.5*q.w,.65):aT;float d=1./(1.25-.22*p.z)*1.2;vec2 s=uC.xy+vec2(p.x,-p.y)*d*uC.z;gl_Position=vec4(s/uV*2.-1.,0.,1.);gl_Position.y=-gl_Position.y;}`,
    `uniform vec3 uA,uB,uD;uniform float uO;varying float vT,vD;void main(){vec3 c=vT<.5?mix(uA,uB,vT*2.):mix(uB,uD,vT*2.-1.);gl_FragColor=vec4(c*uO*(.28+.72*vD),0.);}`);
  const glow = prog('attribute vec2 aQ;uniform vec3 uC;uniform vec2 uV;varying vec2 v;void main(){v=aQ;vec2 s=(uC.xy+aQ*uC.z)/uV*2.-1.;gl_Position=vec4(s.x,-s.y,0.,1.);}',
    'uniform vec3 uB;uniform float uO;varying vec2 v;void main(){float d=max(0.,1.-length(v));gl_FragColor=vec4(uB*uO*d*d*d,0.);}');
  const star = prog('attribute vec3 aS;uniform float uY,uP;void main(){vec2 p=vec2(aS.x,fract(aS.y-uY*(.3+aS.z)));gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);gl_PointSize=(1.+aS.z*1.6)*uP;}',
    'void main(){gl_FragColor=vec4(.62,.55,.72,0.)*max(0.,1.-2.*length(gl_PointCoord-.5));}');
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const stars = gl.createBuffer(), NS = 260; gl.bindBuffer(gl.ARRAY_BUFFER, stars); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: NS * 3 }, rnd)), gl.STATIC_DRAW);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);

  const hex = (h) => [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255);
  const PAL = [['ff3a1e', 'ff8a2a', 'ff5aa8'], ['c8500a', 'ffa63d', 'ffe0a0'], ['8a1c6a', 'ff4fa6', 'ffc4de'], ['a01220', 'ff4a2e', 'ffb070'], ['2a34d0', '6a80ff', 'c4d0ff'], ['5a1cb8', 'b06bff', 'ffb4e0']].map((p) => p.map(hex));

  /* ---------- who lives here ---------- */
  const kinds = [['hopf', .86, .2], ['hopf', .86, .2], ['torus', .7, .2], ['torus', .7, .2], ['sphere', 0, 0], ['planet', 0, 0], ['chaos', 0, 0], ['bell', 0, 0], ['cube', .55, 0]];
  const turn = () => [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU], rate = (s) => [0, 1, 2, 3].map(() => (rnd() - .5) * s);
  const folk = Array.from({ length: 84 }, (_, i) => {
    const big = i % 9 === 0, k = kinds[floor(rnd() * kinds.length)], z = rnd();
    return { m: k[0], K: k[1], Q: k[2], x: rnd(), y: rnd(), z: .12 + .5 * z, r: big ? 30 + rnd() * 26 : 7 + rnd() * rnd() * 22, pal: PAL[floor(rnd() * 6)], a: turn(), w: rate(1.1), f: [rnd() * TAU, rnd() * TAU, .05 + rnd() * .12, .04 + rnd() * .1], dx: 0, dy: 0, o: 0 };
  });
  const big = { hopf: ['hopfL', .9, .24], torus: ['torusL', .72, .1], hopf2: ['hopf2', .84, .2], sphere: ['sphere', 0, 0], planet: ['planet', 0, 0] };
  const seats = [...document.querySelectorAll('[data-orb]')].map((el) => {
    const hero = el.id === 'orb', w = el.classList.contains('w'), b = big[hero ? 'hopf' : el.dataset.orb], tool = !hero && !w;
    const s = { el, hero, m: tool && el.dataset.orb === 'torus' ? 'torus' : b[0], K: b[1], Q: b[2], k: +el.dataset.k, pal: PAL[el.dataset.pal], a: hero ? [.5, .95, .3, .2] : w ? [.25, .2, rnd() * 6, .1] : turn(), w: hero ? [.1, .05, .07, .06] : w ? [.05, .03, .16, .12] : rate(.7), o: hero ? .2 : w ? .2 : .34, go: 1, want: 1 };
    el.addEventListener('pointerenter', () => s.want = 3.4); el.addEventListener('pointerleave', () => s.want = 1);
    return s;
  });
  const quiet = [...document.querySelectorAll('[data-quiet],.w')];

  /* ---------- size, scroll, pointer ---------- */
  let W, H, D, zones = [], need = true, mx = -999, my = -999, drag = null;
  function size() {
    W = innerWidth; H = innerHeight; D = min(devicePixelRatio || 1, W < 760 ? 2 : 1.75);
    cv.width = W * D; cv.height = H * D; gl.viewport(0, 0, cv.width, cv.height); zone();
  }
  function zone() { zones = quiet.map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top + scrollY, b.right, b.bottom + scrollY]; }); need = true; }
  addEventListener('resize', size); addEventListener('load', zone); document.fonts?.ready.then(zone); addEventListener('scroll', () => need = true, { passive: true });
  addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; }, { passive: true });
  document.addEventListener('pointerleave', () => mx = my = -999);
  const orb = document.getElementById('orb'), hero = seats.find((s) => s.hero); let vx = 0, vy = 0;
  orb.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; orb.setPointerCapture(e.pointerId); });
  orb.addEventListener('pointermove', (e) => { if (!drag) return; vx = (e.clientX - drag[0]) * .006; vy = (e.clientY - drag[1]) * .006; drag = [e.clientX, e.clientY]; hero.a[0] += vx; hero.a[3] += vy; hero.a[1] += vy * .5; need = true; });
  for (const t of ['pointerup', 'pointercancel']) orb.addEventListener(t, () => drag = null);

  /* ---------- drawing ---------- */
  function rot(a, flat) { // turns in the xw, yz, xy and zw planes; flat shapes only turn in 3D
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const [i, j, t] of flat ? [[0, 2, a[0]], [1, 2, a[1]], [0, 1, a[2]]] : [[0, 3, a[0]], [2, 3, a[3]], [1, 2, a[1]], [0, 1, a[2]]]) {
      const c = cos(t), s = sin(t); for (let k = 0; k < 4; k++) { const p = m[k * 4 + i], q = m[k * 4 + j]; m[k * 4 + i] = c * p - s * q; m[k * 4 + j] = s * p + c * q; }
    }
    return m;
  }
  const jobs = [];
  function flush() {
    gl.useProgram(glow.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(glow.aQ); gl.vertexAttribPointer(glow.aQ, 2, gl.FLOAT, false, 0, 0); gl.uniform2f(glow.uV, W, H);
    for (const [s, x, y, r, o] of jobs) { gl.uniform3f(glow.uC, x, y, r * 2.1); gl.uniform3fv(glow.uB, s.pal[1]); gl.uniform1f(glow.uO, (s.hero ? .5 : r > 90 ? .34 : .42) * o); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.useProgram(line.p); gl.uniform2f(line.uV, W, H);
    for (const [s, x, y, r, o] of jobs) {
      const m = mesh[s.m]; gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      gl.enableVertexAttribArray(line.aP); gl.vertexAttribPointer(line.aP, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(line.aT); gl.vertexAttribPointer(line.aT, 1, gl.FLOAT, false, 20, 16);
      gl.uniformMatrix4fv(line.uR, false, rot(s.a, !s.K)); gl.uniform3f(line.uC, x, y, r); gl.uniform1f(line.uK, s.K); gl.uniform1f(line.uQ, s.Q);
      gl.uniform3fv(line.uA, s.pal[0]); gl.uniform3fv(line.uB, s.pal[1]); gl.uniform3fv(line.uD, s.pal[2]); gl.uniform1f(line.uO, o); gl.drawElements(gl.LINES, m.n, gl.UNSIGNED_SHORT, 0);
    }
    jobs.length = 0;
  }
  let last = 0, T = 40, slow = 0, crowd = W < 760 ? 44 : 84;
  function frame(now) {
    requestAnimationFrame(frame);
    const still = calm.matches; if (still && !need) return; need = false;
    const raw = (now - last) / 1000, dt = still ? 0 : min(.05, raw); last = now; T += dt;
    if (!still && raw > .034 && raw < .5) { if (++slow > 50 && crowd > 26) { crowd -= 14; slow = 0; } } else slow = max(0, slow - 1); // fewer shapes on slow machines
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(star.p); gl.bindBuffer(gl.ARRAY_BUFFER, stars); gl.enableVertexAttribArray(star.aS); gl.vertexAttribPointer(star.aS, 3, gl.FLOAT, false, 0, 0); gl.uniform1f(star.uY, scrollY / H * .12); gl.uniform1f(star.uP, D); gl.drawArrays(gl.POINTS, 0, NS);
    const n = W < 760 ? min(crowd, 44) : crowd, pad = 90, sm = W < 760 ? .8 : 1;
    for (let i = 0; i < n; i++) {
      const s = folk[i], r = s.r * sm, span = H + pad * 2;
      const x = s.x * (W + 80) - 40 + 46 * sin(T * s.f[2] * 2 + s.f[0]) + 24 * sin(T * s.f[3] * 3.1 + s.f[1]);
      let y = s.y * span - scrollY * s.z + 40 * cos(T * s.f[3] * 2 + s.f[1]); y = ((y % span) + span) % span - pad;
      const ex = x + s.dx - mx, ey = y + s.dy - my, d = hypot(ex, ey), push = max(0, 1 - d / 150);
      s.dx += (ex / (d || 1) * push * 90 - s.dx) * min(1, dt * 2.6); s.dy += (ey / (d || 1) * push * 90 - s.dy) * min(1, dt * 2.6);
      for (let k = 0; k < 4; k++) s.a[k] += s.w[k] * dt * (1 + push * 5);
      const X = x + s.dx, Y = y + s.dy; let near = 1e9;
      for (const z of zones) near = min(near, hypot(max(z[0] - X, 0, X - z[2]), max(z[1] - scrollY - Y, 0, Y - z[3] + scrollY)) - r);
      const want = max(0, min(1, near / 36 + .15)); s.o += (want - s.o) * (still ? 1 : min(1, dt * 4)); // step aside for words
      if (s.o > .01) jobs.push([s, X, Y, r, s.o * (.34 + .2 * s.z) * min(1, .22 + r / 44) * (s.K ? 1 : .8)]);
    }
    if (!drag) { hero.a[0] += vx *= .95; hero.a[3] += vy *= .95; }
    for (const s of seats) {
      const b = s.el.getBoundingClientRect(); if (b.bottom < -80 || b.top > H + 80) continue;
      s.go += (s.want - s.go) * min(1, dt * 3); for (let k = 0; k < 4; k++) s.a[k] += s.w[k] * dt * (s.hero ? 1 : s.go);
      jobs.push([s, b.left + b.width / 2, b.top + b.height / 2, b.width * s.k, s.o]);
    }
    flush();
  }
  size(); requestAnimationFrame(frame);
}
}
