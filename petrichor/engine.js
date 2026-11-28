'use strict';
// ====== ENGINE WebGL2: skinned GLB, PBR-lite, shadow map, MSAA HDR, DOF/SSAO/bloom post ======
const W = 720, H = 1280;
const canvas = document.getElementById('c');
canvas.width = W; canvas.height = H;
const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance' });
if (!gl) throw new Error('no webgl2');
gl.getExtension('EXT_color_buffer_float');
gl.getExtension('EXT_color_buffer_half_float');
gl.getExtension('OES_texture_float_linear');

// ---------- math ----------
const V3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
const M4 = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
  ortho(l, r, b, t, n, f) { const o = M4.id(); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n); o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); return o; },
  lookAt(e, c, up) { const z = V3.norm(V3.sub(e, c)), x = V3.norm(V3.cross(up, z)), y = V3.cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V3.dot(x, e), -V3.dot(y, e), -V3.dot(z, e), 1]); },
  trans: (x, y, z) => { const o = M4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
  scale: (x, y, z) => { const o = M4.id(); o[0] = x; o[5] = y; o[10] = z; return o; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a), o = M4.id(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
  rotX(a) { const c = Math.cos(a), s = Math.sin(a), o = M4.id(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a), o = M4.id(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
  fromQuat(q) { const [x, y, z, w] = q, o = M4.id(); o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y + z * w); o[2] = 2 * (x * z - y * w); o[4] = 2 * (x * y - z * w); o[5] = 1 - 2 * (x * x + z * z); o[6] = 2 * (y * z + x * w); o[8] = 2 * (x * z + y * w); o[9] = 2 * (y * z - x * w); o[10] = 1 - 2 * (x * x + y * y); return o; },
  TRS(t, q, s) { const m = M4.fromQuat(q); for (let i = 0; i < 3; i++) { m[i] *= s[0]; m[4 + i] *= s[1]; m[8 + i] *= s[2]; } m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; return m; },
  nm3(m) { // inverse transpose of upper 3x3 -> mat3
    const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C || 1, id = 1 / det;
    return new Float32Array([A * id, B * id, C * id, (c * h - b * i) * id, (a * i - c * g) * id, (b * g - a * h) * id, (b * f - c * e) * id, (c * d - a * f) * id, (a * e - b * d) * id]);
  },
};
const Q = {
  mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; },
  conj: a => [-a[0], -a[1], -a[2], a[3]],
  axis(ax, ang) { const s = Math.sin(ang / 2), n = V3.norm(ax); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(ang / 2)]; },
  slerp(a, b, t) { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; } let k0, k1; if (d > 0.9995) { k0 = 1 - t; k1 = t; } else { const th = Math.acos(d), s = Math.sin(th); k0 = Math.sin((1 - t) * th) / s; k1 = Math.sin(t * th) / s; } const r = [k0 * a[0] + k1 * b[0], k0 * a[1] + k1 * b[1], k0 * a[2] + k1 * b[2], k0 * a[3] + k1 * b[3]]; const l = Math.hypot(...r); return r.map(v => v / l); },
  ID: [0, 0, 0, 1],
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function hash2(n, k) { const s = Math.sin(n * 127.1 + k * 269.5 + 183.3) * 43758.5453123; return s - Math.floor(s); }
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---------- GL helpers ----------
function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); const ln = src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'); throw new Error('SHADER: ' + log + '\n' + ln.slice(0, 6000)); } return s; }
function program(vs, fs, defs = '') {
  const h = '#version 300 es\n' + defs + '\n';
  const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, h + vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, h + 'precision highp float; precision highp int; precision highp sampler2DShadow;\n' + fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('LINK: ' + gl.getProgramInfoLog(p));
  p.loc = {}; p.L = n => (n in p.loc) ? p.loc[n] : (p.loc[n] = gl.getUniformLocation(p, n)); return p;
}
const u1f = (p, n, v) => gl.uniform1f(p.L(n), v);
const u1i = (p, n, v) => gl.uniform1i(p.L(n), v);
const u2 = (p, n, v) => gl.uniform2f(p.L(n), v[0], v[1]);
const u3 = (p, n, v) => gl.uniform3f(p.L(n), v[0], v[1], v[2]);
const u4 = (p, n, v) => gl.uniform4f(p.L(n), v[0], v[1], v[2], v[3]);
const um4 = (p, n, v) => gl.uniformMatrix4fv(p.L(n), false, v);
const um3 = (p, n, v) => gl.uniformMatrix3fv(p.L(n), false, v);

function makeTex(w, h, ifmt, fmt, type, data, filter = gl.LINEAR, wrap = gl.REPEAT, mips = false) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (mips) { gl.generateMipmap(gl.TEXTURE_2D); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
  return t;
}
function makeRT(w, h, fmt = gl.RGBA16F) {
  const t = makeTex(w, h, fmt, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR, gl.CLAMP_TO_EDGE);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return { t, f, w, h };
}

// ---------- geometry ----------
function makeMesh(pos, nrm, uv, idx) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const n = pos.length / 3, d = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) { d[i * 8] = pos[i * 3]; d[i * 8 + 1] = pos[i * 3 + 1]; d[i * 8 + 2] = pos[i * 3 + 2]; d[i * 8 + 3] = nrm[i * 3]; d[i * 8 + 4] = nrm[i * 3 + 1]; d[i * 8 + 5] = nrm[i * 3 + 2]; d[i * 8 + 6] = uv ? uv[i * 2] : 0; d[i * 8 + 7] = uv ? uv[i * 2 + 1] : 0; }
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); const ix = n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: idx.length, type: n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}
class MB { // mesh builder
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  v(p, n, u) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u[0], u[1]); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build() { return makeMesh(new Float32Array(this.p), new Float32Array(this.n), new Float32Array(this.u), this.i); }
}
function geoBox(sx = 1, sy = 1, sz = 1) {
  const b = new MB(), hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const F = [[[0, 0, 1], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], [[0, 0, -1], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]], [[1, 0, 0], [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]], [[-1, 0, 0], [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]], [[0, 1, 0], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]], [[0, -1, 0], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]];
  for (const f of F) { const n = f[0], a = b.v(f[1], n, [0, 0]), c = b.v(f[2], n, [1, 0]), d = b.v(f[3], n, [1, 1]), e = b.v(f[4], n, [0, 1]); b.quad(a, c, d, e); }
  return b.build();
}
function geoSphere(r = 1, seg = 24, rings = 16) {
  const b = new MB();
  for (let j = 0; j <= rings; j++) { const v = j / rings, th = v * Math.PI; for (let i = 0; i <= seg; i++) { const u = i / seg, ph = u * Math.PI * 2; const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; b.v([n[0] * r, n[1] * r, n[2] * r], n, [u, 1 - v]); } }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, c = a + seg + 1; b.quad(a, c, c + 1, a + 1); }
  return b.build();
}
function geoCyl(r0 = 1, r1 = 1, h = 1, seg = 20, caps = true) {
  const b = new MB(); const sl = (r0 - r1) / h;
  for (let i = 0; i <= seg; i++) { const u = i / seg, a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); const n = V3.norm([c, sl, s]); b.v([c * r0, 0, s * r0], n, [u, 0]); b.v([c * r1, h, s * r1], n, [u, 1]); }
  for (let i = 0; i < seg; i++) { const a = i * 2; b.quad(a, a + 1, a + 3, a + 2); }
  if (caps) { for (const [y, r, ny] of [[h, r1, 1], [0, r0, -1]]) { const c0 = b.v([0, y, 0], [0, ny, 0], [.5, .5]); const s0 = b.p.length / 3; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; b.v([Math.cos(a) * r, y, Math.sin(a) * r], [0, ny, 0], [.5 + Math.cos(a) * .5, .5 + Math.sin(a) * .5]); } for (let i = 0; i < seg; i++) { if (ny > 0) b.tri(c0, s0 + i + 1, s0 + i); else b.tri(c0, s0 + i, s0 + i + 1); } } }
  return b.build();
}
function geoQuad(w = 1, h = 1) { const b = new MB(); const a = b.v([-w / 2, -h / 2, 0], [0, 0, 1], [0, 0]), c = b.v([w / 2, -h / 2, 0], [0, 0, 1], [1, 0]), d = b.v([w / 2, h / 2, 0], [0, 0, 1], [1, 1]), e = b.v([-w / 2, h / 2, 0], [0, 0, 1], [0, 1]); b.quad(a, c, d, e); return b.build(); }
function geoPlaneXZ(sx, sz, nx = 1, nz = 1) { const b = new MB(); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) b.v([(i / nx - .5) * sx, 0, (j / nz - .5) * sz], [0, 1, 0], [i / nx, j / nz]); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; b.quad(a, c, c + 1, a + 1); } return b.build(); }

// ---------- GLB loader (skinned) ----------
async function loadGLB(url) {
  const buf = await (await fetch(url)).arrayBuffer(); const dv = new DataView(buf);
  const jl = dv.getUint32(12, true); const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const bo = 20 + jl, bl = dv.getUint32(bo, true); const bin = buf.slice(bo + 8, bo + 8 + bl); const bd = new DataView(bin);
  const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const CTS = { 5126: [Float32Array, 'getFloat32', 4], 5123: [Uint16Array, 'getUint16', 2], 5125: [Uint32Array, 'getUint32', 4], 5121: [Uint8Array, 'getUint8', 1] };
  function acc(i) { const a = json.accessors[i], bv = json.bufferViews[a.bufferView], nc = NC[a.type], [CT, gn, sz] = CTS[a.componentType]; const stride = bv.byteStride || nc * sz, base = (bv.byteOffset || 0) + (a.byteOffset || 0); const out = new CT(a.count * nc); for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) out[k * nc + c] = bd[gn](base + k * stride + c * sz, true); return out; }
  const nodes = json.nodes.map((n, i) => ({ i, name: n.name, t: n.translation || [0, 0, 0], r: n.rotation || [0, 0, 0, 1], s: n.scale || [1, 1, 1], ch: n.children || [], mesh: n.mesh, skin: n.skin, parent: -1 }));
  nodes.forEach(n => n.ch.forEach(c => nodes[c].parent = n.i));
  const order = []; (function walk(i) { order.push(i); nodes[i].ch.forEach(walk); }); const roots = json.scenes[0].nodes; roots.forEach(function w(i) { order.push(i); nodes[i].ch.forEach(w); });
  const sk = json.skins[0]; const ibm = acc(sk.inverseBindMatrices); const joints = sk.joints;
  const anims = {}; for (const a of json.animations) { const ch = a.channels.map(c => { const s = a.samplers[c.sampler]; return { node: c.target.node, path: c.target.path, t: acc(s.input), v: acc(s.output), step: s.interpolation === 'STEP' }; }); anims[a.name] = { ch, dur: Math.max(...ch.map(c => c.t[c.t.length - 1])) }; }
  // meshes
  const prims = []; let ymin = 1e9, ymax = -1e9;
  nodes.forEach(n => {
    if (n.mesh === undefined) return;
    for (const p of json.meshes[n.mesh].primitives) {
      const P = acc(p.attributes.POSITION), Nn = acc(p.attributes.NORMAL), J = acc(p.attributes.JOINTS_0), Wt = acc(p.attributes.WEIGHTS_0), I = acc(p.indices);
      for (let k = 1; k < P.length; k += 3) { ymin = Math.min(ymin, P[k]); ymax = Math.max(ymax, P[k]); }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      let b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, Nn, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, J, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, 0, 0);
      b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, Wt, gl.STATIC_DRAW); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
      b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null);
      const m = json.materials[p.material]; prims.push({ vao, count: I.length, type: I instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, name: m.name, col: m.pbrMetallicRoughness.baseColorFactor });
    }
  });
  const glb = { nodes, order, joints, ibm, anims, prims, height: ymax - ymin, ymin, ymax, byName: {} };
  nodes.forEach(n => glb.byName[n.name] = n.i);
  glb.local = nodes.map(n => ({ t: n.t.slice(), r: n.r.slice(), s: n.s.slice() }));
  glb.glob = nodes.map(() => M4.id()); glb.gq = nodes.map(() => [0, 0, 0, 1]);
  glb.ovr = {}; glb.bones = new Float32Array(48 * 16);
  glb.pose = function (animName, time, ovr, blend) {
    const loc = this.local; const nodes = this.nodes;
    for (let i = 0; i < nodes.length; i++) { loc[i].t = nodes[i].t.slice(); loc[i].r = nodes[i].r.slice(); loc[i].s = nodes[i].s.slice(); }
    const apply = (an, tt, w) => {
      const a = this.anims[an]; if (!a) return; const t = ((tt % a.dur) + a.dur) % a.dur;
      for (const c of a.ch) {
        const T = c.t; let k = 0; while (k < T.length - 2 && T[k + 1] <= t) k++; const k1 = Math.min(k + 1, T.length - 1); const f = c.step || T[k1] === T[k] ? 0 : (t - T[k]) / (T[k1] - T[k]); const nc = c.path === 'rotation' ? 4 : 3;
        const A = Array.from(c.v.slice(k * nc, k * nc + nc)), B = Array.from(c.v.slice(k1 * nc, k1 * nc + nc));
        const L = loc[c.node];
        if (c.path === 'rotation') { const v = Q.slerp(A, B, f); L.r = w >= 1 ? v : Q.slerp(L.r, v, w); }
        else { const v = A.map((x, j) => x + (B[j] - x) * f); const tgt = c.path === 'translation' ? 't' : 's'; L[tgt] = w >= 1 ? v : L[tgt].map((x, j) => x + (v[j] - x) * w); }
      }
    };
    apply(animName, time, 1);
    if (blend) apply(blend.name, blend.time, blend.w);
    for (const i of this.order) {
      const n = nodes[i], L = loc[i]; let q = L.r; const pq = n.parent >= 0 ? this.gq[n.parent] : [0, 0, 0, 1];
      if (ovr && ovr[n.name]) q = Q.mul(Q.conj(pq), Q.mul(ovr[n.name], Q.mul(pq, q)));
      this.gq[i] = Q.mul(pq, q);
      const lm = M4.TRS(L.t, q, L.s); this.glob[i] = n.parent >= 0 ? M4.mul(this.glob[n.parent], lm) : lm;
    }
    for (let j = 0; j < this.joints.length; j++) { const m = M4.mul(this.glob[this.joints[j]], this.ibm.subarray(j * 16, j * 16 + 16)); this.bones.set(m, j * 16); }
  };
  glb.nodePos = function (name) { const m = this.glob[this.byName[name]]; return [m[12], m[13], m[14]]; };
  return glb;
}

// ---------- shaders ----------
const GLSL_COMMON = `
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=hash12(i),b=hash12(i+vec2(1,0)),c=hash12(i+vec2(0,1)),d=hash12(i+vec2(1,1)); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.2); a*=.5;} return s; }
float fbm3(vec2 p){ float s=0.,a=.5; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.2); a*=.5;} return s; }
float pathX(float z){ return 0.9*sin(z*0.11)+0.4*sin(z*0.31+1.0); }
`;
const VS_STATIC = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUV;
uniform mat4 u_vp; uniform mat4 u_model; uniform mat3 u_nm; uniform float u_time; uniform float u_sway;
out vec3 vW; out vec3 vN; out vec3 vO; out vec2 vUV;
void main(){ vec4 w=u_model*vec4(aP,1.);
 if(u_sway>0.){ float h=max(aP.y,0.); w.x+=sin(u_time*1.3+w.z*.7+w.x*.3)*u_sway*h*h*.012; w.z+=cos(u_time*1.1+w.x*.6)*u_sway*h*h*.008; }
 vW=w.xyz; vN=normalize(u_nm*aN); vO=aP; vUV=aUV; gl_Position=u_vp*w; }`;
const VS_SKIN = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in uvec4 aJ; layout(location=3) in vec4 aW;
uniform mat4 u_vp; uniform mat4 u_model; uniform mat4 u_bones[48];
out vec3 vW; out vec3 vN; out vec3 vO; out vec2 vUV;
void main(){ mat4 s=aW.x*u_bones[aJ.x]+aW.y*u_bones[aJ.y]+aW.z*u_bones[aJ.z]+aW.w*u_bones[aJ.w];
 vec4 w=u_model*(s*vec4(aP,1.)); vW=w.xyz; vN=normalize(mat3(u_model)*mat3(s)*aN); vO=aP; vUV=vec2(0.); gl_Position=u_vp*w; }`;
const FS_SHADOW = `precision highp float; in vec3 vW; in vec3 vN; in vec3 vO; in vec2 vUV; uniform int u_mode; out vec4 o;
float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){ if(u_mode==5){ vec2 q=vUV*2.-1.; if(abs(q.x)>0.95-0.55*abs(q.y)*abs(q.y)) discard; } o=vec4(1.); }`;
const FS_MAIN = GLSL_COMMON + `
precision highp float; precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec3 vO; in vec2 vUV; out vec4 o;
uniform vec3 u_cam, u_sunDir, u_sunCol, u_skyTop, u_skyHor, u_skyAmb, u_gnd, u_fogCol; uniform float u_fog, u_wet, u_storm, u_time, u_rain, u_spots;
uniform mat4 u_shM; uniform sampler2DShadow u_sh; uniform sampler2D u_soil; uniform sampler2D u_grassT; uniform sampler2D u_decal; uniform float u_shTexel;
uniform int u_mode; uniform vec4 u_col; uniform vec3 u_col2; uniform float u_rough, u_metal, u_sss, u_wetAff, u_tile, u_two, u_emis, u_noiseAmt;
uniform int u_cls;
vec3 skyCol(vec3 d, bool clouds){
  float h=clamp(d.y,0.,1.); vec3 col=mix(u_skyHor,u_skyTop,pow(h,.42));
  float sd=max(dot(d,u_sunDir),0.); col+=u_sunCol*(pow(sd,48.)*.25+pow(sd,5.)*.10)*(1.-u_storm*.85);
  if(d.y>-0.05){ vec2 p=d.xz/(max(d.y,0.)+.14); p*=.5; p+=vec2(u_time*.012,u_time*.005);
    float n; float lit=0.;
    if(clouds){ n=fbm(p*1.3)*.62+fbm(p*3.3+7.)*.38; float n2=fbm(p*1.3+u_sunDir.xz*.12)*.62+fbm(p*3.3+7.+u_sunDir.xz*.3)*.38; lit=clamp((n-n2)*6.+.5,0.,1.); }
    else n=fbm3(p*1.3);
    float dens=smoothstep(.50-u_storm*.34,.88-u_storm*.18,n);
    vec3 base=mix(vec3(.80,.83,.88),vec3(.15,.17,.21),u_storm*(.35+.65*dens));
    vec3 cl=base*mix(.75,1.15,lit*(1.-u_storm*.7))+u_sunCol*lit*.10*(1.-u_storm);
    cl=mix(cl,cl*.78,smoothstep(.4,1.,dens)*u_storm);
    float hf=smoothstep(.0,.30,d.y); col=mix(col,cl,dens*hf*(.35+.65*u_storm+.35*(1.-u_storm)));
  }
  return col;
}
float shadowF(vec3 w, vec3 n){
  vec4 s=u_shM*vec4(w+n*0.035,1.); vec3 p=s.xyz/s.w*.5+.5; if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||p.z>1.) return 1.;
  float t=u_shTexel, r=0.; float b=p.z-0.0006;
  r+=texture(u_sh,vec3(p.xy+vec2(-1.5,-.5)*t,b)); r+=texture(u_sh,vec3(p.xy+vec2(.5,-1.5)*t,b)); r+=texture(u_sh,vec3(p.xy+vec2(1.5,.5)*t,b)); r+=texture(u_sh,vec3(p.xy+vec2(-.5,1.5)*t,b));
  r+=texture(u_sh,vec3(p.xy,b));
  return r/5.;
}
vec2 ripples(vec2 p, float t, float inten){
  vec2 g=vec2(0.); vec2 q=p*3.2; vec2 ci=floor(q);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 c=ci+vec2(float(i),float(j)); vec2 h=hash22(c); float ph=fract(t*(.55+.5*h.x)+h.y); vec2 ctr=c+.2+.6*hash22(c+9.7); vec2 d=q-ctr; float r=length(d); float R=ph*.9; float w=exp(-pow((r-R)/.07,2.)); float amp=w*(1.-ph)*sin((r-R)*30.); if(hash12(c+3.1)>inten) amp=0.; g+=normalize(d+1e-4)*amp; }
  return g*.5;
}
void main(){
  vec3 N=normalize(vN); vec3 V=normalize(u_cam-vW); float dist=length(u_cam-vW);
  if(u_two>.5 && !gl_FrontFacing) N=-N;
  vec3 alb=u_col.rgb; float rough=u_rough, metal=u_metal, ao=1., sss=u_sss, wetAff=u_wetAff, emis=u_emis; float trans=0.; float alphaOut=1.;
  vec3 spCol=vec3(1.);
  if(u_mode==1){ // ground
    vec2 p=vW.xz; float px=pathX(p.y); float dx=p.x-px;
    float gn=fbm(p*.9); float m=smoothstep(1.55,2.7,abs(dx)+(gn-.5)*1.4);
    vec4 s1=texture(u_soil,p*.31), s2=texture(u_soil,p*.047+.37); vec4 s3=texture(u_soil,p*1.9+.11);
    vec3 soil=mix(s1.rgb,s2.rgb,.45); float sh=mix(s1.a,s3.a,.35)*(.6+.4*s2.a);
    vec4 g1=texture(u_grassT,p*.55), g2=texture(u_grassT,p*.09);
    vec3 grass=mix(g1.rgb,g2.rgb,.5);
    float rutL=exp(-pow((dx+.72)/.2,2.)), rutR=exp(-pow((dx-.72)/.2,2.)); float rut=max(rutL,rutR)*(.55+.45*vnoise(p*vec2(.7,.5)));
    float low=fbm(p*.33+3.)*.7-rut*.55+(abs(dx)>1.2?.18:0.);
    float height=sh*.045-rut*.05+gn*.02;
    alb=mix(soil,grass,m); rough=mix(.92,.88,m);
    // drop-marks (first rain) and general wetness
    float dm=0.; { vec2 q=p*4.; vec2 ci=floor(q); vec2 f=fract(q); float hh=hash12(ci); vec2 ctr=.2+.6*hash22(ci+1.7); float rr=length(f-ctr); float rad=.06+.1*hash12(ci+8.); dm=(hh<u_spots)?smoothstep(rad,rad*.55,rr):0.; }
    float wetBase=clamp(u_wet*(.55+.6*gn)+dm*.9,0.,1.);
    float pud=smoothstep(u_wet*.78-.26,u_wet*.78-.12,-low+.0)*(1.-m*.85); pud=clamp(pud*step(.38,u_wet),0.,1.);
    float wet=max(wetBase,pud);
    alb*=mix(1.,.56,wetBase); alb=mix(alb,alb*vec3(.9,.8,.75),wetBase*.4);
    rough=mix(rough,.28,wetBase*.8); metal=0.;
    // normal from height (derivative bump)
    float hb=height*1.0; vec3 dpx=dFdx(vW), dpy=dFdy(vW); float dhx=dFdx(hb), dhy=dFdy(hb);
    vec3 r1=cross(dpy,N), r2=cross(N,dpx); float det=dot(dpx,r1); vec3 grad=sign(det)*(dhx*r1+dhy*r2); N=normalize(abs(det)*N-grad*3.);
    ao=mix(.55,1.,sstepGround(sh));
    if(pud>0.01){ vec2 rp=ripples(p,u_time,u_rain*1.2); vec3 Nw=normalize(vec3(rp.x*.35*u_rain,1.,rp.y*.35*u_rain)); N=normalize(mix(N,Nw,pud)); alb=mix(alb,vec3(.045,.032,.024),pud); rough=mix(rough,.03,pud); }
    wetAff=0.;
  } else if(u_mode==2){ // wood planks along vUV.y... planks horizontal
    vec2 uv=vUV*u_tile; float row=floor(uv.y); float f=fract(uv.y); float grain=fbm3(vec2(uv.x*1.5+row*7.3,uv.y*18.));
    float gap=smoothstep(.0,.04,f)*smoothstep(1.,.96,f); alb=u_col.rgb*(.7+.5*grain)*mix(.35,1.,gap)*(.9+.2*hash12(vec2(row,3.)));
    ao=mix(.5,1.,gap); rough=.82; wetAff=.9;
    N=normalize(N+vec3(0.,(grain-.5)*.08,0.)+vec3(0.,0.,(f-.5)*.0));
  } else if(u_mode==3){ // roof tiles (terracotta) rows along uv.y, columns along uv.x
    vec2 uv=vUV*u_tile; float row=floor(uv.y); vec2 f=vec2(fract(uv.x+.5*mod(row,2.)),fract(uv.y)); float col=hash12(vec2(floor(uv.x+.5*mod(row,2.)),row));
    float edge=smoothstep(.0,.12,f.y)*smoothstep(.0,.05,f.x)*smoothstep(1.,.95,f.x);
    float cur=sin(f.x*3.14159); alb=u_col.rgb*(.72+.4*col)*(.65+.35*edge)*(.8+.3*fbm3(uv*3.)); ao=mix(.45,1.,edge); rough=.7; wetAff=.9;
    N=normalize(N+vec3((f.x-.5)*.35,0.,0.)+vec3(0.,0.,-(f.y-.5)*.2));
  } else if(u_mode==4){ // bark
    float n=fbm3(vec2(vUV.x*14.,vUV.y*3.5)); float n2=fbm3(vec2(vUV.x*40.,vUV.y*9.)); alb=u_col.rgb*(.55+.8*n)*(.8+.4*n2); rough=.95; ao=.6+.4*n; wetAff=.9;
  } else if(u_mode==5){ // leaf cards / leaflets
    vec2 q=vUV*2.-1.; float edge=abs(q.x)-(.95-.55*q.y*q.y); if(edge>0.) discard;
    float vein=smoothstep(.06,.0,abs(q.x))*.35+smoothstep(.04,.0,abs(fract(q.y*5.+abs(q.x)*3.)-.5)-.45)*.1;
    float v=hash12(floor(vW.xz*2.+vW.y)); alb=u_col.rgb*(.7+.5*v)*(1.-vein*.5); rough=.55; trans=.55; wetAff=.8; sss=.0;
    ao=mix(.35,1.,clamp(vO.y*.18+.5,0.,1.));
  } else if(u_mode==6){ // character
    vec3 cn=u_col.rgb; alb=cn; float nz=vnoise(vW.xy*95.)*.5+vnoise(vW.zy*95.)*.5;
    if(u_cls==0){ rough=.52; sss=.85; alb*=.96+.08*nz; spCol=vec3(1.); }
    else if(u_cls==1){ rough=.88; sss=.1; float wv=sin(vW.y*420.)*sin((vW.x+vW.z)*420.); alb*=.9+.1*nz+.03*wv; }
    else if(u_cls==2){ rough=.62; sss=0.; }
    else if(u_cls==3){ rough=.38; sss=.05; }
    else if(u_cls==4){ rough=.18; sss=0.; }
    else { rough=.45; sss=.1; }
    ao=mix(.5,1.,smoothstep(.0,.55,vW.y)); wetAff=.85;
  } else if(u_mode==7){ // soil cutaway face. uv: x 0..1 across, y 0..1 bottom..top, u_tile = aspect
    vec2 uv=vUV; vec2 p=vec2(uv.x*u_tile,uv.y); float top=.92; // surface line fraction
    float wob=(fbm3(p*vec2(5.,6.))-.5)*.05; float d=top+wob-uv.y; // depth below surface (0..)
    vec3 humus=vec3(.17,.10,.065), top2=vec3(.36,.20,.11), sub=vec3(.55,.32,.17), clay=vec3(.66,.40,.23), parent=vec3(.60,.52,.40);
    float lay1=smoothstep(.06,.11,d+wob*.5), lay2=smoothstep(.30,.36,d+wob), lay3=smoothstep(.55,.62,d+wob*1.5);
    vec3 c=mix(humus,top2,lay1); c=mix(c,sub,lay2); c=mix(c,clay,lay3);
    float spk=fbm(p*vec2(38.,38.)); c*=.7+.6*spk; c*=.9+.2*vnoise(p*160.);
    // grains
    vec2 gq=p*vec2(60.,60.); vec2 gi=floor(gq); float gh=hash12(gi); vec2 gc=.3+.4*hash22(gi+4.); float gr=length(fract(gq)-gc); if(gh>.82){ c=mix(c,parent*(.7+.6*hash12(gi+2.)),smoothstep(.2,.1,gr)); }
    // pebbles
    vec2 sq=p*vec2(9.,9.); vec2 si=floor(sq); float sh2=hash12(si+13.); vec2 sc=.3+.4*hash22(si+21.); vec2 sd=(fract(sq)-sc); float sr=length(sd*vec2(1.,1.4)); float ps=.14+.1*hash12(si+5.);
    if(sh2>.72 && d>.12){ float m2=smoothstep(ps,ps*.78,sr); c=mix(c,parent*(.55+.5*hash12(si+8.)),m2); ao*=mix(1.,.55,smoothstep(ps*1.5,ps,sr)*(1.-m2)); }
    // pores (air pockets) dark
    vec2 pq=p*vec2(14.,14.); vec2 pi_=floor(pq); float ph=hash12(pi_+31.); vec2 pc=.25+.5*hash22(pi_+7.); float pr=length((fract(pq)-pc)*vec2(1.,1.3)); float pp=.08+.07*hash12(pi_+2.);
    if(ph>.55 && d>.015 && d<.42){ float m3=smoothstep(pp,pp*.6,pr); c=mix(c,vec3(.03,.018,.012),m3); ao*=mix(1.,.5,smoothstep(pp*2.,pp,pr)); }
    // roots: descending curved lines from plant stems
    float rootm=0.; for(int k=0;k<4;k++){ float kf=float(k); float x0=.18+kf*.22+(hash12(vec2(kf,3.))-.5)*.07; float sw=sin(uv.y*(15.+kf*4.)+kf*2.)*.018*(1.+(1.-uv.y)*2.); float xr=x0+sw+(1.-uv.y)*(hash12(vec2(kf,9.))-.5)*.18; float wd=.0075*smoothstep(.0,.5,uv.y-.35)+.0028; float rr=abs(uv.x-xr); float yclip=smoothstep(.34-.05*hash12(vec2(kf,5.)),.42,uv.y); rootm=max(rootm,smoothstep(wd,wd*.4,rr)*yclip*step(uv.y,top)); }
    c=mix(c,vec3(.78,.66,.47),rootm*.85);
    // surface cut edge
    c*=smoothstep(-.012,.0,d);  if(d<0.){ alb=vec3(.1,.07,.05); } else alb=c;
    alb*=mix(1.,.62,u_wet*.7*smoothstep(.0,.35,.4-d)); rough=.93; ao*=smoothstep(.0,.03,uv.x)*smoothstep(1.,.97,uv.x)*smoothstep(.0,.02,uv.y); wetAff=0.;
    N=normalize(N+vec3((spk-.5)*.18,(vnoise(p*90.)-.5)*.14,0.));
  } else if(u_mode==8){ // plaster / concrete
    float n=fbm3(vUV*u_tile*6.); alb=u_col.rgb*(.75+.4*n); rough=.9; wetAff=.9; ao=.7+.3*n;
  } else if(u_mode==9){ rough=.05; wetAff=0.;
  } else if(u_mode==10){ // blob shadow
    vec2 q=vUV*2.-1.; float a=smoothstep(1.,.0,length(q)); o=vec4(0.,0.,0.,a*a*u_col.a); return;
  } else if(u_mode==12){ // rock
    float n=fbm(vO.xz*6.+vO.y*3.); float m=fbm3(vW.xz*20.); alb=u_col.rgb*(.55+.8*n)*(.85+.3*m); rough=.9; wetAff=1.; ao=.6+.4*n;
  } else if(u_mode==13){ // metal
    alb=u_col.rgb; rough=.35; metal=.8; wetAff=.5;
  } else if(u_mode==15){ // sign board: wood + text decal on front (+z local) face
    vec2 uv=vUV; float grain=fbm3(vec2(uv.x*7.,uv.y*34.)); alb=u_col.rgb*(.72+.42*grain); rough=.75; wetAff=.9;
    if(vO.z>.49){ vec4 dc=texture(u_decal,vec2(uv.x,1.-uv.y)); alb=mix(alb,dc.rgb*.92,dc.a); float fr=min(min(uv.x,1.-uv.x)*4.,min(uv.y,1.-uv.y)); alb*=mix(.5,1.,smoothstep(.0,.07,fr)); rough=mix(rough,.6,dc.a); }
  } else if(u_mode==16){ // soil block top surface
    vec4 s1=texture(u_soil,vW.xz*.9), s2=texture(u_soil,vW.xz*3.1+.3); alb=mix(s1.rgb,s2.rgb,.4)*.85; rough=.92; wetAff=0.; ao=.75+.25*s1.a;
  } else if(u_mode==14){ // glass window (dark with sky reflection)
    alb=vec3(.02,.03,.04); rough=.04; metal=.0;
  } else {
    float n=vnoise(vW.xz*8.+vW.y*8.)*u_noiseAmt; alb*=1.-u_noiseAmt*.5+n;
  }
  // wetness
  float wet=u_wet*wetAff; alb*=mix(1.,.62,wet); rough=mix(rough,min(rough,.22),wet*.7);
  vec3 L=u_sunDir; float ndl=dot(N,L); float sh=shadowF(vW,N);
  vec3 sunC=u_sunCol;
  vec3 diff=alb*sunC*max(ndl,0.)*sh;
  if(sss>0.){ float wrap=max((ndl+.55)/1.55,0.)-max(ndl,0.); diff+=alb*vec3(1.,.38,.22)*sunC*sss*wrap*sh*1.3; }
  if(trans>0.){ float back=max(-ndl,0.); diff+=alb*vec3(.8,1.,.35)*sunC*back*trans*(.4+.6*sh); }
  vec3 amb=mix(u_gnd,u_skyAmb,N.y*.5+.5); diff+=alb*amb*ao*1.0;
  // specular
  vec3 Hh=normalize(L+V); float nh=max(dot(N,Hh),0.), nv=max(dot(N,V),1e-3), nl=max(ndl,0.); float a=max(rough*rough,.002), a2=a*a;
  float dd=nh*nh*(a2-1.)+1.; float D=a2/(3.14159*dd*dd); float k=(rough+1.)*(rough+1.)/8.; float Vv=1./((nv*(1.-k)+k)*(nl*(1.-k)+k)+1e-4);
  vec3 F0=mix(vec3(.04),alb,metal); vec3 F=F0+(1.-F0)*pow(1.-max(dot(Hh,V),0.),5.);
  vec3 spec=F*D*Vv*.25*nl*sunC*sh*spCol;
  vec3 R=reflect(-V,N); vec3 envc=skyCol(R,false); vec3 Fe=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.);
  float horizon=clamp(1.+R.y*2.,0.,1.); envc=mix(u_gnd*.8,envc,horizon);
  spec+=envc*Fe*ao*(1.-rough*.6)*mix(1.,1.,sh);
  vec3 col=diff*(1.-metal)+spec+alb*emis;
  // fog
  float fg=1.-exp(-dist*u_fog*(1.+u_rain*.7)); float hfg=exp(-max(vW.y,0.)*.06); fg=clamp(fg*hfg,0.,.97);
  vec3 fogc=mix(u_fogCol,skyCol(normalize(vec3(-V.x,0.02,-V.z)),false),.5);
  col=mix(col,fogc,fg);
  o=vec4(col,dist);
}
float sstepGround(float h){ return clamp(h*1.6,0.,1.); }
`.replace('float sstepGround(float h){ return clamp(h*1.6,0.,1.); }', '').replace('void main(){\n  vec3 N=normalize(vN);', 'float sstepGround(float h){ return clamp(h*1.6+.2,0.,1.); }\nvoid main(){\n  vec3 N=normalize(vN);');

// sky dome
const VS_SKY = `layout(location=0) in vec3 aP; uniform mat4 u_vp; uniform vec3 u_cam; out vec3 vD; void main(){ vD=aP; vec4 p=u_vp*vec4(aP*500.+u_cam,1.); gl_Position=p.xyww; }`;
const FS_SKY = GLSL_COMMON + `precision highp float; in vec3 vD; out vec4 o; uniform vec3 u_cam,u_sunDir,u_sunCol,u_skyTop,u_skyHor,u_fogCol; uniform float u_time,u_storm,u_rain;
vec3 skyCol(vec3 d, bool clouds){
  float h=clamp(d.y,0.,1.); vec3 col=mix(u_skyHor,u_skyTop,pow(h,.42));
  float sd=max(dot(d,u_sunDir),0.); col+=u_sunCol*(pow(sd,48.)*.25+pow(sd,5.)*.10)*(1.-u_storm*.85);
  if(d.y>-0.05){ vec2 p=d.xz/(max(d.y,0.)+.14); p*=.5; p+=vec2(u_time*.012,u_time*.005);
    float n=fbm(p*1.3)*.62+fbm(p*3.3+7.)*.38; float n2=fbm(p*1.3+u_sunDir.xz*.12)*.62+fbm(p*3.3+7.+u_sunDir.xz*.3)*.38; float lit=clamp((n-n2)*6.+.5,0.,1.);
    float dens=smoothstep(.50-u_storm*.34,.88-u_storm*.18,n);
    vec3 base=mix(vec3(.80,.83,.88),vec3(.15,.17,.21),u_storm*(.35+.65*dens));
    vec3 cl=base*mix(.75,1.15,lit*(1.-u_storm*.7))+u_sunCol*lit*.10*(1.-u_storm);
    cl=mix(cl,cl*.78,smoothstep(.4,1.,dens)*u_storm);
    float hf=smoothstep(.0,.30,d.y); col=mix(col,cl,dens*hf*(.35+.65*u_storm+.35*(1.-u_storm)));
    // second higher layer
    vec2 p2=d.xz/(max(d.y,0.)+.3)*.25+vec2(u_time*.006,-u_time*.003); float n3=fbm(p2*2.1+3.); float d3=smoothstep(.45-u_storm*.2,.8,n3)*smoothstep(.05,.4,d.y);
    col=mix(col,mix(vec3(.7,.72,.78),vec3(.13,.15,.19),u_storm),d3*.35*(.3+.7*u_storm));
  }
  return col;
}
void main(){ vec3 d=normalize(vD); vec3 c=skyCol(d,true); float hz=1.-smoothstep(.0,.16,d.y); c=mix(c,u_fogCol,hz*.85); if(d.y<0.) c=u_fogCol*.9; o=vec4(c,2000.); }`;

// sprites
const VS_SPR = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aDir; layout(location=2) in vec2 aSize; layout(location=3) in vec4 aCol; layout(location=4) in float aKind;
uniform mat4 u_vp; uniform vec3 u_cam; uniform vec3 u_right; uniform vec3 u_up; uniform float u_fog;
out vec2 vQ; out vec4 vC; out float vK; out float vFog;
void main(){
  vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.; vQ=q; vC=aCol; vK=aKind;
  vec3 w;
  if(aKind<1.5 && aKind>.5){ vec3 ax=normalize(aDir); vec3 vd=normalize(aPos-u_cam); vec3 rt=normalize(cross(ax,vd)); w=aPos+rt*q.x*aSize.x*.5+ax*q.y*aSize.y*.5; }
  else if(aKind>1.5 && aKind<2.5){ w=aPos+vec3(q.x,0.,q.y)*aSize.x; }
  else { w=aPos+(u_right*q.x+u_up*q.y)*aSize.x; }
  float d=length(w-u_cam); vFog=exp(-d*u_fog*.5); gl_Position=u_vp*vec4(w,1.);
}`;
const FS_SPR = `precision highp float; in vec2 vQ; in vec4 vC; in float vK; in float vFog; out vec4 o;
void main(){ float m=0.; vec2 q=vQ;
  if(vK<.5){ float r=length(q); m=pow(max(1.-r,0.),2.); }
  else if(vK<1.5){ float a=1.-abs(q.x); float b=smoothstep(1.,.6,abs(q.y)); m=a*a*b*(.35+.65*(1.-abs(q.y))*0.+.65*smoothstep(-1.,.4,q.y)); }
  else if(vK<2.5){ float r=length(q); m=exp(-pow((r-.82)/.09,2.))*(1.-smoothstep(.9,1.,r)); }
  else if(vK<3.5){ float r=length(q); m=pow(max(1.-r,0.),1.4)*.5; }
  else { float r=length(q); m=smoothstep(1.,.25,r); }
  if(m<=0.003) discard; vec4 c=vC; o=vec4(c.rgb*m*vFog,c.a*m*vFog); }`;

// grass
const VS_GRASS = GLSL_COMMON + `
uniform mat4 u_vp; uniform vec3 u_cam; uniform float u_time, u_wet, u_storm, u_wind; uniform vec4 u_field; // x0,z0,sx,sz
uniform float u_seed; uniform vec3 u_sunDir, u_sunCol, u_skyAmb, u_gnd; uniform float u_hmul;
out vec3 vCol; out float vDist; out vec3 vW;
float h1(float n){ return fract(sin(n*127.1+u_seed)*43758.5453); }
void main(){
  float id=float(gl_InstanceID); float lv=float(gl_VertexID>>1)/3.; float side=float(gl_VertexID&1)*2.-1.;
  float r1=h1(id), r2=h1(id+.37), r3=h1(id+.71), r4=h1(id+.13), r5=h1(id+.93);
  vec2 p=u_field.xy+vec2(r1,r2)*u_field.zw;
  float dx=p.x-pathX(p.y); float edge=smoothstep(1.7,2.9,abs(dx)+(fbm3(p*.9)-.5)*1.4);
  float keep=step(.0,edge-r3*.95+ (r3>.6?0.:0.));
  float ht=(.18+.45*r4*r4+.1*r5)*u_hmul*(.6+.7*smoothstep(.3,1.,edge)); ht*= (1.+.4*vnoise(p*.6));
  float ang=r5*6.283; vec2 dir=vec2(cos(ang),sin(ang));
  float wind=sin(u_time*(1.6+u_wind)+p.x*.5+p.y*.3+r1*6.)*.5+sin(u_time*3.1+p.x*1.7)*.2; float sway=(wind*(.05+.05*u_wind))*lv*lv*ht*3.;
  float bend=lv*lv*ht*.55;
  vec3 pos=vec3(p.x,0.,p.y); pos.xz+=dir*bend+vec2(sway,sway*.5); pos.y=lv*ht*(1.-.25*lv*lv)+0.;
  vec2 rt=vec2(-dir.y,dir.x); float wd=.012*(1.-lv*.92)+.0012; pos.xz+=rt*side*wd;
  if(keep<.5) pos=vec3(0.,-50.,0.);
  vec3 g=mix(vec3(.10,.19,.05),vec3(.34,.52,.14),lv); g*=.75+.5*r2; g=mix(g,vec3(.5,.45,.17)*.7,smoothstep(.75,1.,r1)*.4);
  g*=mix(1.,.55,u_wet*.7); float ao=mix(.35,1.,lv); vec3 N=normalize(vec3(dir*.4,1.));
  float ndl=max(dot(N,u_sunDir),0.)*.7+.3*max(-dot(N,u_sunDir),0.); vCol=g*(u_sunCol*ndl*ao+mix(u_gnd,u_skyAmb,.7)*ao*1.15);
  vW=pos; vDist=length(pos-u_cam); gl_Position=u_vp*vec4(pos,1.);
}`;
const FS_GRASS = GLSL_COMMON + `precision highp float; in vec3 vCol; in float vDist; in vec3 vW; out vec4 o; uniform vec3 u_fogCol; uniform float u_fog, u_rain;
void main(){ float fg=1.-exp(-vDist*u_fog*(1.+u_rain*.7)); fg=clamp(fg*exp(-max(vW.y,0.)*.06),0.,.97); o=vec4(mix(vCol,u_fogCol,fg),vDist); }`;

// post
const VS_FS = `layout(location=0) in vec2 aP; out vec2 vUv; void main(){ vUv=aP*.5+.5; gl_Position=vec4(aP,0.,1.); }`;
const FS_BRIGHT = `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D u_t; uniform float u_thr;
void main(){ vec3 c=vec3(0.); vec2 px=1./vec2(textureSize(u_t,0)); for(int j=0;j<2;j++)for(int i=0;i<2;i++) { vec3 s=texture(u_t,vUv+(vec2(float(i),float(j))-.5)*px).rgb; if(any(isnan(s))||any(isinf(s))||!(s.r>=0.&&s.g>=0.&&s.b>=0.)) s=vec3(0.); c+=min(s,vec3(64.))*.25; } float l=max(c.r,max(c.g,c.b)); float k=max(l-u_thr,0.)/(l+1e-3); o=vec4(c*k,1.); }`;
const FS_BLUR = `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D u_t; uniform vec2 u_dir;
void main(){ vec3 c=texture(u_t,vUv).rgb*.2270270270; c+=(texture(u_t,vUv+u_dir*1.3846153846).rgb+texture(u_t,vUv-u_dir*1.3846153846).rgb)*.3162162162; c+=(texture(u_t,vUv+u_dir*3.2307692308).rgb+texture(u_t,vUv-u_dir*3.2307692308).rgb)*.0702702703; o=vec4(c,1.); }`;
const FS_DOWN = `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D u_t;
void main(){ vec2 px=1./vec2(textureSize(u_t,0)); vec3 c=texture(u_t,vUv+px*vec2(-1,-1)).rgb+texture(u_t,vUv+px*vec2(1,-1)).rgb+texture(u_t,vUv+px*vec2(-1,1)).rgb+texture(u_t,vUv+px*vec2(1,1)).rgb; o=vec4(c*.25,1.); }`;
const FS_POST = `precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D u_hdr, u_b0, u_b1, u_b2; uniform vec2 u_px; uniform float u_focus, u_aper, u_time, u_bloom, u_exposure, u_fade, u_rainLens, u_sat; uniform vec3 u_tint;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float coc(float d){ return clamp(u_aper*abs(1./max(u_focus,.05)-1./max(d,.05))*28.,0.,14.); }
void main(){
  vec4 c0=texture(u_hdr,vUv); if(any(isnan(c0.rgb))||any(isinf(c0.rgb))) c0.rgb=vec3(0.); float d0=c0.a; float cc=coc(d0);
  vec3 col=c0.rgb; float wsum=1.;
  vec2 pxu=vUv/u_px; float rot=ign(pxu)*6.2831;
  if(cc>.35){ col=vec3(0.); wsum=0.;
    for(int i=0;i<40;i++){ float fi=float(i)+.5; float r=sqrt(fi/40.); float a=fi*2.39996+rot; vec2 off=vec2(cos(a),sin(a))*r*cc; vec4 s=texture(u_hdr,vUv+off*u_px); if(any(isnan(s.rgb))||any(isinf(s.rgb))) s.rgb=vec3(0.); float sc=coc(s.a); float rr=r*cc; float w=(sc+.5>=rr?1.:0.); if(s.a<d0 && sc<rr) w=0.; w=max(w,.001); col+=s.rgb*w; wsum+=w; }
    col/=wsum; }
  // SSAO from depth
  float ao=0.; { float R=mix(.25,.9,clamp(d0/12.,0.,1.)); float rad=clamp(32./(d0+1.),4.,46.);
    for(int i=0;i<12;i++){ float fi=float(i)+.5; float a=fi*2.39996+rot*1.7; float r=sqrt(fi/12.)*rad; vec4 s=texture(u_hdr,vUv+vec2(cos(a),sin(a))*r*u_px); float dd=d0-s.a; ao+=smoothstep(.04,.3,dd)*(1.-smoothstep(.3,R*2.2,dd)); }
    ao=1.-ao/12.*.85; }
  col*=mix(1.,ao,clamp(1.-d0/40.,0.,1.));
  vec3 bl=texture(u_b0,vUv).rgb*.5+texture(u_b1,vUv).rgb*.8+texture(u_b2,vUv).rgb*1.1; col+=bl*u_bloom;
  col*=u_exposure; col*=u_tint;
  // chromatic edge
  vec2 cu=vUv-.5; float vg=dot(cu,cu);
  col=aces(col); col=pow(col,vec3(1./2.2));
  float l=dot(col,vec3(.299,.587,.114)); col=mix(vec3(l),col,u_sat);
  col=mix(col,col*col*(3.-2.*col),.28);
  col*=1.-smoothstep(.12,.62,vg)*.55;
  col+=(ign(pxu+u_time*61.)-.5)*.022;
  col*=u_fade;
  o=vec4(col,1.);
}`;

// ---------- procedural textures (baked once) ----------
function periodicNoise(per) { const g = new Float32Array(per * per); for (let i = 0; i < g.length; i++) g[i] = hash2(i, 7.7); return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const X0 = ((xi % per) + per) % per, X1 = (X0 + 1) % per, Y0 = ((yi % per) + per) % per, Y1 = (Y0 + 1) % per; const a = g[Y0 * per + X0], b = g[Y0 * per + X1], c = g[Y1 * per + X0], d = g[Y1 * per + X1]; return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; }; }
function bakeSoil(N = 768) {
  const per = 8, nz = periodicNoise(per * 16); const px = new Uint8Array(N * N * 4);
  const cell = (x, y, f) => { const X = x * f, Y = y * f, xi = Math.floor(X), yi = Math.floor(Y); let d1 = 9, id = 0, cx = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const gx = ((xi + i) % f + f) % f, gy = ((yi + j) % f + f) % f; const jx = hash2(gx + gy * 97, 1.3), jy = hash2(gx + gy * 97, 2.9); const dx = xi + i + jx - X, dy = yi + j + jy - Y; const d = Math.hypot(dx, dy); if (d < d1) { d1 = d; id = hash2(gx + gy * 97, 5.1); } } return [d1, id]; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let f = 0, a = .5, fr = 4; for (let o = 0; o < 6; o++) { f += a * nz(u * fr, v * fr); fr *= 2; a *= .5; } f /= .97;
    const big = nz(u * 4, v * 4), mid = nz(u * 32, v * 32);
    let r = 0.60, g = 0.34, b = 0.20; const dk = clamp(1.3 - f * 1.5, 0, 1); const k = .55 + .6 * f; r *= k; g *= k; b *= k;
    // pebbles
    const [d, id] = cell(u, v, 38); const rad = .1 + .22 * hash2(id * 100, 1); let peb = d < rad ? 1 - d / rad : 0; const pk = id > .68 ? 1 : 0; peb *= pk;
    const pc = [.50 + .2 * hash2(id * 50, 3), .44 + .15 * hash2(id * 50, 4), .36 + .15 * hash2(id * 50, 5)];
    const [d2, id2] = cell(u, v, 120); const rad2 = .22 * hash2(id2 * 100, 2); let peb2 = (d2 < rad2 && id2 > .6) ? 1 - d2 / rad2 : 0;
    let h = f * .65 + mid * .2 + big * .15;
    const pm = clamp(peb * 3, 0, 1); r = mix(r, pc[0], pm); g = mix(g, pc[1], pm); b = mix(b, pc[2], pm); h += peb * 1.4 + peb2 * .5;
    const grit = nz(u * 256, v * 256); r *= .88 + .24 * grit; g *= .88 + .24 * grit; b *= .88 + .24 * grit;
    const i = (y * N + x) * 4; px[i] = clamp(r * 255, 0, 255); px[i + 1] = clamp(g * 255, 0, 255); px[i + 2] = clamp(b * 255, 0, 255); px[i + 3] = clamp(h * 140, 0, 255);
  }
  return makeTex(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, px, gl.LINEAR, gl.REPEAT, true);
}
function bakeGrass(N = 512) {
  const nz = periodicNoise(128); const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let f = 0, a = .5, fr = 6; for (let o = 0; o < 5; o++) { f += a * nz(u * fr, v * fr); fr *= 2; a *= .5; }
    const bl = nz(u * 90, v * 14), bl2 = nz(u * 150 + 3, v * 20 + 1); const s = .45 + .7 * f; const g = (bl * .5 + bl2 * .5);
    const r = (.12 + .10 * g) * s, gg = (.22 + .22 * g) * s, b = (.05 + .04 * g) * s; const i = (y * N + x) * 4;
    px[i] = clamp(r * 255 * 1.1, 0, 255); px[i + 1] = clamp(gg * 255 * 1.1, 0, 255); px[i + 2] = clamp(b * 255 * 1.1, 0, 255); px[i + 3] = clamp(f * 200, 0, 255);
  }
  return makeTex(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, px, gl.LINEAR, gl.REPEAT, true);
}

// ---------- renderer state ----------
const R = {};
function initRenderer() {
  R.pStatic = program(VS_STATIC, FS_MAIN); R.pSkin = program(VS_SKIN, FS_MAIN);
  R.pShStatic = program(VS_STATIC, FS_SHADOW); R.pShSkin = program(VS_SKIN, FS_SHADOW);
  R.pSky = program(VS_SKY, FS_SKY); R.pSpr = program(VS_SPR, FS_SPR); R.pGrass = program(VS_GRASS, FS_GRASS);
  R.pBright = program(VS_FS, FS_BRIGHT); R.pBlur = program(VS_FS, FS_BLUR); R.pDown = program(VS_FS, FS_DOWN); R.pPost = program(VS_FS, FS_POST);
  R.soil = bakeSoil(); R.grassT = bakeGrass();
  // fullscreen tri
  R.fsVao = gl.createVertexArray(); gl.bindVertexArray(R.fsVao); const fb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  // sky sphere
  R.skyMesh = geoSphere(1, 32, 20);
  // sprite instance buffer
  R.sprVao = gl.createVertexArray(); gl.bindVertexArray(R.sprVao); R.sprBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, R.sprBuf); R.sprMax = 40000; gl.bufferData(gl.ARRAY_BUFFER, R.sprMax * 13 * 4, gl.DYNAMIC_DRAW);
  const st = 13 * 4; [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 4, 32], [4, 1, 48]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(l, 1); }); gl.bindVertexArray(null);
  R.sprData = new Float32Array(R.sprMax * 13); R.sprN = 0;
  // shadow map
  R.SH = 2048; R.shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, R.shTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, R.SH, R.SH, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  R.shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.shFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, R.shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  R.dummyDepth = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, R.dummyDepth); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  // MSAA scene target
  const SS = 1; R.msFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.msFbo);
  R.msCol = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, R.msCol); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, R.msCol);
  R.msDep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, R.msDep); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, R.msDep);
  R.hdr = makeRT(W, H);
  R.b0a = makeRT(W / 2, H / 2); R.b0b = makeRT(W / 2, H / 2); R.b1a = makeRT(W / 4, H / 4); R.b1b = makeRT(W / 4, H / 4); R.b2a = makeRT(W / 8, H / 8); R.b2b = makeRT(W / 8, H / 8);
  R.meshes = { box: geoBox(), sphere: geoSphere(1, 28, 18), cyl: geoCyl(1, 1, 1, 24, true), cone: geoCyl(1, 0.001, 1, 24, true), quad: geoQuad(1, 1), plane: geoPlaneXZ(1, 1, 1, 1) };
}
function sprReset() { R.sprN = 0; }
function spr(x, y, z, dx, dy, dz, sx, sy, r, g, b, a, kind) {
  if (R.sprN >= R.sprMax) return; const o = R.sprN++ * 13, d = R.sprData; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = dx; d[o + 4] = dy; d[o + 5] = dz; d[o + 6] = sx; d[o + 7] = sy; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; d[o + 12] = kind;
}
function setSceneUniforms(p, S) {
  u3(p, 'u_cam', S.cam); u3(p, 'u_sunDir', S.sunDir); u3(p, 'u_sunCol', S.sunCol); u3(p, 'u_skyTop', S.skyTop); u3(p, 'u_skyHor', S.skyHor); u3(p, 'u_skyAmb', S.skyAmb); u3(p, 'u_gnd', S.gnd); u3(p, 'u_fogCol', S.fogCol);
  u1f(p, 'u_fog', S.fog); u1f(p, 'u_wet', S.wet); u1f(p, 'u_storm', S.storm); u1f(p, 'u_time', S.time); u1f(p, 'u_rain', S.rain); u1f(p, 'u_spots', S.spots);
}
const MATDEF = { mode: 0, col: [.7, .7, .7, 1], rough: .8, metal: 0, sss: 0, wetAff: .6, tile: 1, two: 0, emis: 0, noise: 0.15, cls: 0, sway: 0 };
function setMat(p, m) {
  m = Object.assign({}, MATDEF, m); u1i(p, 'u_mode', m.mode); u4(p, 'u_col', m.col); u1f(p, 'u_rough', m.rough); u1f(p, 'u_metal', m.metal); u1f(p, 'u_sss', m.sss); u1f(p, 'u_wetAff', m.wetAff); u1f(p, 'u_tile', m.tile); u1f(p, 'u_two', m.two); u1f(p, 'u_emis', m.emis); u1f(p, 'u_noiseAmt', m.noise); u1i(p, 'u_cls', m.cls);
  if (p.L('u_sway')) u1f(p, 'u_sway', m.sway);
}
function drawMeshStatic(p, mesh, model, mat, shadow) {
  um4(p, 'u_model', model); if (!shadow) um3(p, 'u_nm', M4.nm3(model)); else um3(p, 'u_nm', M4.nm3(model)); setMat(p, mat);
  gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.count, mesh.type, 0);
}
