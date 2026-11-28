'use strict';
// ====== SCENE: petrichor explainer (kampung, tanah, hujan) ======
const SUN = V3.norm([-0.40, 0.58, -0.70]);
let CH = {}, PROPS = [], SHOTS = [], SUBS = [], LABS = [], TIMING = null, DECAL = null, BLOCK = null;
const track = (t, k) => { if (t <= k[0][0]) return k[0][1]; for (let i = 0; i < k.length - 1; i++) { const a = k[i], b = k[i + 1]; if (t < b[0]) return mix(a[1], b[1], sstep(a[0], b[0], t)); } return k[k.length - 1][1]; };
const win = (t, a, b, fi = .3, fo = .3) => sstep(a, a + fi, t) * (1 - sstep(b - fo, b, t));
const qx = a => Q.axis([1, 0, 0], a), qy = a => Q.axis([0, 1, 0], a), qz = a => Q.axis([0, 0, 1], a);
const qm = (...qs) => qs.reduce((a, b) => Q.mul(a, b));
const pathX = z => 0.9 * Math.sin(z * 0.11) + 0.4 * Math.sin(z * 0.31 + 1.0);

// ---------- helpers ----------
function makeDecal(text, w, h, fg, font) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.clearRect(0, 0, w, h);
  x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 3);
  return makeTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c, gl.LINEAR, gl.CLAMP_TO_EDGE, true);
}
function segMatrix(a, b, r) { const d = V3.sub(b, a), L = V3.len(d), y = V3.norm(d); let x = V3.cross([0, 1, 0], y); if (V3.len(x) < 1e-4) x = [1, 0, 0]; x = V3.norm(x); const z = V3.cross(x, y); const m = new Float32Array([x[0] * r, x[1] * r, x[2] * r, 0, y[0] * L, y[1] * L, y[2] * L, 0, z[0] * r, z[1] * r, z[2] * r, 0, a[0], a[1], a[2], 1]); return m; }
function addP(mesh, pos, ry, sc, mat, cast = true, rx = 0, rz = 0) { let m = M4.mul(M4.trans(pos[0], pos[1], pos[2]), M4.mul(M4.rotY(ry), M4.mul(M4.rotX(rx), M4.mul(M4.rotZ(rz), M4.scale(sc[0], sc[1], sc[2]))))); PROPS.push({ mesh, model: m, mat, cast }); }
function addL(Mh, mesh, pos, sc, mat, cast = true, ry = 0, rx = 0, rz = 0) { let m = M4.mul(M4.trans(pos[0], pos[1], pos[2]), M4.mul(M4.rotY(ry), M4.mul(M4.rotX(rx), M4.mul(M4.rotZ(rz), M4.scale(sc[0], sc[1], sc[2]))))); PROPS.push({ mesh, model: M4.mul(Mh, m), mat, cast }); }

// ---------- foliage builders ----------
function buildPalm(seed, H0, lean) {
  const r = rng(seed * 7919 + 13), trunk = new MB(), fr = new MB(); const N = 18, SEG = 12;
  const dir = r() * 6.283; const lx = Math.cos(dir) * lean, lz = Math.sin(dir) * lean;
  const cp = s => [lx * s * s * H0 * .35, s * H0, lz * s * s * H0 * .35];
  for (let k = 0; k <= N; k++) { const s = k / N, c = cp(s), rad = mix(.22, .12, s) * (1 + .12 * Math.sin(k * 2.7)) * (k === 0 ? 1.4 : 1); const c2 = cp(Math.min(1, s + .02)), tg = V3.norm(V3.sub(c2, c)); for (let i = 0; i <= SEG; i++) { const a = i / SEG * 6.283, nx = Math.cos(a), nz = Math.sin(a); trunk.v([c[0] + nx * rad, c[1], c[2] + nz * rad], V3.norm([nx, .1, nz]), [i / SEG * 2, s * 5]); } }
  for (let k = 0; k < N; k++) for (let i = 0; i < SEG; i++) { const a = k * (SEG + 1) + i, b = a + SEG + 1; trunk.quad(a, b, b + 1, a + 1); }
  const top = cp(1); const nF = 16;
  for (let f = 0; f < nF; f++) {
    const ang = f / nF * 6.283 + r() * .3, el = mix(.95, .15, f % 2 === 0 ? r() * .5 + .35 : r() * .4); const L = 3.6 + r() * 1.1; const dirv = [Math.cos(ang), 0, Math.sin(ang)]; const side = [-dirv[2], 0, dirv[0]];
    const rib = s => [top[0] + dirv[0] * s * L * Math.cos(el) * (1 - .15 * s), top[1] + L * (Math.sin(el) * s * 1.1 - 1.05 * s * s * .85), top[2] + dirv[2] * s * L * Math.cos(el) * (1 - .15 * s)];
    const nl = 26;
    for (let i = 1; i <= nl; i++) {
      const s = i / nl * .96, p = rib(s), p2 = rib(s + .02), tg = V3.norm(V3.sub(p2, p)); const ll = (0.25 + 1.05 * Math.sin(Math.PI * Math.min(1, s * 1.05 + .05)) * (1 - .25 * s)) * 1.0;
      for (const sg of [-1, 1]) {
        const dn = mix(.55, 1.1, s); const ld = V3.norm([side[0] * sg + tg[0] * .55, -dn * .55 + tg[1] * .3, side[2] * sg + tg[2] * .55]); const w = .085; const base = V3.add(p, [0, 0, 0]); const tip = V3.add(p, V3.mul(ld, ll)); const wv = V3.norm(V3.cross(ld, tg)); const nrm = V3.norm(V3.cross(ld, wv));
        const a = fr.v(V3.add(base, V3.mul(wv, -w)), nrm, [0, 0]), b = fr.v(V3.add(base, V3.mul(wv, w)), nrm, [1, 0]), c = fr.v(V3.add(tip, V3.mul(wv, w * .25)), nrm, [1, 1]), d = fr.v(V3.add(tip, V3.mul(wv, -w * .25)), nrm, [0, 1]); fr.quad(a, b, c, d);
      }
    }
    // rib as thin quad strip
    for (let i = 0; i < 8; i++) { const s0 = i / 8 * .96, s1 = (i + 1) / 8 * .96, p0 = rib(s0), p1 = rib(s1); const w0 = .03 * (1 - s0 * .8), w1 = .03 * (1 - s1 * .8); const a = fr.v(V3.add(p0, [0, w0, 0]), [0, 1, 0], [0.5, 0]), b = fr.v(V3.add(p0, [0, -w0, 0]), [0, 1, 0], [0.5, 0]), c = fr.v(V3.add(p1, [0, -w1, 0]), [0, 1, 0], [0.5, 1]), d = fr.v(V3.add(p1, [0, w1, 0]), [0, 1, 0], [0.5, 1]); fr.quad(a, b, c, d); }
  }
  // fix rib uv to avoid discard in leaf shader: ribs use u=.5 -> inside leaf shape
  return { trunk: trunk.build(), fronds: fr.build() };
}
function buildCanopy(seed, R0, n) {
  const r = rng(seed * 4231 + 5), b = new MB();
  for (let i = 0; i < n; i++) {
    let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1);
    const sh = Math.hypot(x, y, z) || 1, rr = (0.55 + 0.45 * Math.pow(r(), .35)); x = x / sh * rr; y = y / sh * rr * .78; z = z / sh * rr; const c = [x * R0, y * R0, z * R0]; const nn = V3.norm([x, y * 1.1 + .15, z]);
    const ang = r() * 6.283, sz = .26 + r() * .22; let u = V3.norm(V3.cross(nn, [Math.sin(ang), .3, Math.cos(ang)])); const v = V3.norm(V3.cross(u, nn)); const ww = sz * .55, hh = sz;
    const a = b.v(V3.add(c, V3.add(V3.mul(u, -ww), V3.mul(v, -hh))), nn, [0, 0]), bb = b.v(V3.add(c, V3.add(V3.mul(u, ww), V3.mul(v, -hh))), nn, [1, 0]), cc = b.v(V3.add(c, V3.add(V3.mul(u, ww), V3.mul(v, hh))), nn, [1, 1]), d = b.v(V3.add(c, V3.add(V3.mul(u, -ww), V3.mul(v, hh))), nn, [0, 1]); b.quad(a, bb, cc, d);
  }
  return b.build();
}
function buildHills() {
  const b = new MB(); const NA = 160;
  for (const [rad, h0, amp, ph, f] of [[210, 14, 22, 1.7, 3], [150, 6, 9, 0.4, 5]]) {
    const s0 = b.p.length / 3;
    for (let i = 0; i <= NA; i++) { const a = i / NA * 6.283; const h = h0 + amp * (.5 + .5 * Math.sin(a * f + ph)) * (.6 + .4 * Math.sin(a * 7.3 + ph * 2)) + 5 * Math.sin(a * 13 + ph); const x = Math.cos(a) * rad, z = Math.sin(a) * rad; b.v([x, -2, z], [0, 1, 0], [i / NA, 0]); b.v([x, Math.max(h, 1), z], [0, 1, 0], [i / NA, 1]); }
    for (let i = 0; i < NA; i++) { const a = s0 + i * 2; b.quad(a, a + 2, a + 3, a + 1); }
  }
  return b.build();
}

// ---------- world build ----------
function buildWorld() {
  const Mx = R.meshes;
  // sign decal
  DECAL = makeDecal("MEN'S GIBRIG", 1024, 256, '#f6efe0', '700 128px Poppins');
  // far hills
  PROPS.push({ mesh: buildHills(), model: M4.id(), mat: { mode: 0, col: [.07, .12, .08, 1], rough: 1, wetAff: 0, noise: 0 }, cast: false, noShadowRecv: true });
  // house
  const Mh = M4.mul(M4.trans(-8.6, 0, -13.5), M4.rotY(.42));
  const wallH = 2.7, hw = 3.2, hd = 2.3; const wood = { mode: 2, col: [.55, .38, .22, 1], tile: 14, rough: .85, wetAff: .9 };
  addL(Mh, Mx.box, [0, .22, 0], [hw * 2 + .3, .44, hd * 2 + .3], { mode: 8, col: [.55, .53, .5, 1], tile: 2 });
  addL(Mh, Mx.box, [0, .44 + wallH / 2, hd], [hw * 2, wallH, .14], wood); addL(Mh, Mx.box, [0, .44 + wallH / 2, -hd], [hw * 2, wallH, .14], wood);
  addL(Mh, Mx.box, [hw, .44 + wallH / 2, 0], [.14, wallH, hd * 2], wood); addL(Mh, Mx.box, [-hw, .44 + wallH / 2, 0], [.14, wallH, hd * 2], wood);
  // gables
  const gb = new MB(); const rise = (hd + .5) * Math.tan(.49); for (const zz of [hd, -hd]) { const nz = zz > 0 ? 1 : -1; const a = gb.v([-hw, 0, zz], [0, 0, nz], [0, 0]), b2 = gb.v([hw, 0, zz], [0, 0, nz], [1, 0]), c = gb.v([0, 0 + rise * .82, zz], [0, 0, nz], [.5, 1]); if (nz > 0) gb.tri(a, b2, c); else gb.tri(b2, a, c); }
  PROPS.push({ mesh: gb.build(), model: M4.mul(Mh, M4.trans(0, .44 + wallH, 0)), mat: wood, cast: true });
  const hd2 = hd + .55, th = .49, sl = hd2 / Math.cos(th);
  const roofMat = { mode: 3, col: [.62, .24, .13, 1], tile: 16, rough: .7, wetAff: .9 };
  addL(Mh, Mx.box, [0, .44 + wallH + hd2 * Math.tan(th) / 2, hd2 / 2], [hw * 2 + 1.2, .09, sl], roofMat, true, 0, th); addL(Mh, Mx.box, [0, .44 + wallH + hd2 * Math.tan(th) / 2, -hd2 / 2], [hw * 2 + 1.2, .09, sl], roofMat, true, 0, -th);
  addL(Mh, Mx.box, [0, .44 + wallH + hd2 * Math.tan(th) + .05, 0], [hw * 2 + 1.3, .12, .3], roofMat, true);
  // door + windows (front = +z)
  addL(Mh, Mx.box, [-1.2, .44 + 1.05, hd + .08], [1.0, 2.1, .06], { mode: 2, col: [.30, .19, .10, 1], tile: 6, rough: .8 });
  for (const wx of [1.0, 2.2]) { addL(Mh, Mx.box, [wx, 1.8, hd + .08], [.9, 1.0, .06], { mode: 14 }); PROPS.push({ mesh: Mx.box, model: M4.mul(Mh, M4.mul(M4.trans(wx, 1.8, hd + .1), M4.scale(.82, .92, .02))), mat: { mode: 0, col: [1., .62, .28, 1], rough: .5, emis: 0, noise: 0 }, cast: false, winGlow: true }); addL(Mh, Mx.box, [wx, 1.8, hd + .12], [1.0, .06, .05], wood); addL(Mh, Mx.box, [wx, 1.8, hd + .12], [.06, 1.1, .05], wood); }
  // porch
  addL(Mh, Mx.box, [0, .5, hd + 1.1], [hw * 2, .12, 2.0], { mode: 8, col: [.5, .48, .45, 1], tile: 3 });
  for (const px of [-hw + .2, -1.5, 1.5, hw - .2]) addL(Mh, Mx.cyl, [px, .56, hd + 1.9], [.07, 2.4, .07], wood);
  addL(Mh, Mx.box, [0, 3.0, hd + 1.1], [hw * 2 + .2, .1, 2.3], roofMat, true, 0, .08);
  // bench
  addL(Mh, Mx.box, [1.8, .85, hd + .9], [1.5, .06, .4], wood); addL(Mh, Mx.box, [1.2, .68, hd + .9], [.06, .34, .36], wood); addL(Mh, Mx.box, [2.4, .68, hd + .9], [.06, .34, .36], wood);
  // sign board
  addL(Mh, Mx.box, [-1.2, 2.55, hd + .12], [1.8, .42, .05], { mode: 15, col: [.35, .24, .14, 1], rough: .7 }); PROPS[PROPS.length - 1].decal = true;
  // roadside sign board (watermark), faces the main camera axis
  { const sx = -2.2, sz = -4.3, ry = .12, wood2 = { mode: 2, col: [.42, .29, .17, 1], tile: 3, rough: .85, wetAff: .9 };
    for (const dx of [-.72, .72]) addP(Mx.box, [sx + Math.cos(ry) * dx, 1.15, sz - Math.sin(ry) * dx], ry, [.09, 2.3, .09], wood2);
    addP(Mx.box, [sx, 2.05, sz + .03], ry, [1.75, .5, .06], { mode: 15, col: [.36, .24, .13, 1], rough: .75 }); PROPS[PROPS.length - 1].decal = true; }
  // palms
  const palmPos = [[5.4, -7.5, .06, 8.5, .22], [8.2, -13, .1, 9.6, .18], [-3.2, -19, .3, 9.0, .26], [11.5, -3.5, .8, 8.0, .3], [-13, -5.5, .5, 9.5, .2], [-5.2, -7.2, 1.2, 7.5, .16], [14.5, -10, 2.2, 10, .2], [2.0, -24, 1.0, 10, .15]];
  palmPos.forEach(([x, z, sd, h, lean], i) => { const pm = buildPalm(sd * 10 + i, h, lean); addP(pm.trunk, [x, 0, z], i * .7, [1, 1, 1], { mode: 4, col: [.42, .34, .26, 1], rough: .95 }, true); addP(pm.fronds, [x, 0, z], i * .7, [1, 1, 1], { mode: 5, col: [.10, .26, .07, 1], two: 1, sway: 1, wetAff: .9 }, true); });
  // broadleaf trees
  [[-6.8, -8.4, 2.6, 5.0, 1], [10, -17, 3.4, 6.0, 2], [-12, -17, 3.0, 5.5, 3], [16, -6, 2.8, 5.5, 4], [6.5, -26, 3.5, 6.5, 5]].forEach(([x, z, R0, h, sd]) => {
    addP(R.meshes.cyl, [x, 0, z], 0, [.18, h * .75, .18], { mode: 4, col: [.30, .22, .15, 1], rough: .95 }); const cn = buildCanopy(sd, R0, 520); addP(cn, [x, h * .78 + R0 * .35, z], sd, [1, 1, 1], { mode: 5, col: [.10 + sd * .005, .24, .07, 1], two: 1, sway: 1, wetAff: .9 }, true);
  });
  // utility pole + wires
  const poles = [[3.8, -6.2], [-9.0, -4.4], [-22, -2.5], [17.5, -8.4]];
  poles.forEach(([x, z]) => { addP(Mx.cyl, [x, 0, z], 0, [.1, 7.2, .1], { mode: 8, col: [.45, .43, .40, 1], tile: 3 }); addP(Mx.box, [x, 6.6, z], 0, [1.8, .08, .08], { mode: 2, col: [.3, .22, .15, 1], tile: 4 }); for (const dx of [-.8, 0, .8]) addP(Mx.cyl, [x + dx, 6.62, z], 0, [.03, .12, .03], { mode: 13, col: [.7, .7, .72, 1] }); });
  for (let i = 0; i < poles.length - 1; i++) for (const dx of [-.8, 0, .8]) { const A = [poles[i][0] + dx, 6.75, poles[i][1]], B = [poles[i + 1][0] + dx, 6.75, poles[i + 1][1]]; let prev = A; for (let k = 1; k <= 14; k++) { const s = k / 14; const p = V3.lerp(A, B, s); p[1] -= Math.sin(s * Math.PI) * .9; PROPS.push({ mesh: Mx.cyl, model: segMatrix(prev, p, .012), mat: { mode: 13, col: [.05, .05, .06, 1] }, cast: false }); prev = p; } }
  // fence along path
  for (let z = -12; z <= 8; z += 1.6) { const x = pathX(z) + 3.6; addP(Mx.cyl, [x, 0, z], 0, [.05, 1.15, .05], { mode: 2, col: [.5, .36, .22, 1], tile: 6, wetAff: .9 }); }
  for (let z = -12; z < 8; z += 1.6) for (const hy of [.55, .95]) { const A = [pathX(z) + 3.6, hy, z], B = [pathX(z + 1.6) + 3.6, hy, z + 1.6]; PROPS.push({ mesh: Mx.cyl, model: segMatrix(A, B, .028), mat: { mode: 2, col: [.5, .36, .22, 1], tile: 6, wetAff: .9 }, cast: true }); }
  // rocks
  [[-1.9, 1.6, .18], [2.3, -1.6, .24], [-2.6, -3.0, .3], [4.4, 3.2, .2], [-4.2, 4.5, .26], [1.0, 5.5, .15]].forEach(([x, z, s], i) => addP(Mx.sphere, [x + pathX(z) * .2, s * .3, z], i * 1.3, [s * 1.4, s * .8, s * 1.1], { mode: 12, col: [.42, .40, .37, 1], rough: .9 }));
  // water jar & bucket props near house porch for life
  addL(Mh, Mx.cyl, [-2.6, .55, hd + 1.0], [.32, .5, .32], { mode: 0, col: [.35, .2, .12, 1], rough: .75 });
  // cutaway block
  const bx = 3.35, bz = 2.1, bw = 2.5, bh = 1.05, bd = 1.1; BLOCK = { x: bx, z: bz, w: bw, h: bh, d: bd, pieces: [] };
  const faceMat = (t) => ({ mode: 7, col: [1, 1, 1, 1], tile: t, rough: .93, wetAff: 0 });
  BLOCK.pieces.push({ mesh: Mx.quad, model: M4.mul(M4.trans(bx, bh / 2, bz + bd / 2), M4.scale(bw, bh, 1)), mat: faceMat(bw) });
  BLOCK.pieces.push({ mesh: Mx.quad, model: M4.mul(M4.trans(bx, bh / 2, bz - bd / 2), M4.mul(M4.rotY(Math.PI), M4.scale(bw, bh, 1))), mat: faceMat(bw) });
  BLOCK.pieces.push({ mesh: Mx.quad, model: M4.mul(M4.trans(bx + bw / 2, bh / 2, bz), M4.mul(M4.rotY(Math.PI / 2), M4.scale(bd, bh, 1))), mat: faceMat(bd) });
  BLOCK.pieces.push({ mesh: Mx.quad, model: M4.mul(M4.trans(bx - bw / 2, bh / 2, bz), M4.mul(M4.rotY(-Math.PI / 2), M4.scale(bd, bh, 1))), mat: faceMat(bd) });
  BLOCK.pieces.push({ mesh: Mx.plane, model: M4.mul(M4.trans(bx, bh, bz), M4.scale(bw, 1, bd)), mat: { mode: 16, col: [1, 1, 1, 1], rough: .9 } });
  // seedlings on block top
  const r = rng(77); for (let i = 0; i < 7; i++) { const sx = bx + (r() - .5) * (bw - .4), sz = bz + (r() - .5) * (bd - .3), hgt = .12 + r() * .16; BLOCK.pieces.push({ mesh: Mx.cyl, model: M4.mul(M4.trans(sx, bh, sz), M4.scale(.008, hgt, .008)), mat: { mode: 0, col: [.25, .45, .12, 1], rough: .6, wetAff: .6 }, cast: true }); const cn = buildCanopy(30 + i, .06, 14); BLOCK.pieces.push({ mesh: cn, model: M4.mul(M4.trans(sx, bh + hgt, sz), M4.rotY(i)), mat: { mode: 5, col: [.18, .45, .10, 1], two: 1, wetAff: .8 }, cast: true }); }
  // grass tufts on top (small box blades via cones)
  for (let i = 0; i < 70; i++) { const sx = bx + (r() - .5) * (bw - .1), sz = bz + (r() - .5) * (bd - .1), hgt = .05 + r() * .09; BLOCK.pieces.push({ mesh: Mx.cone, model: M4.mul(M4.trans(sx, bh, sz), M4.mul(M4.rotZ((r() - .5) * .6), M4.scale(.006, hgt, .006))), mat: { mode: 0, col: [.22, .42, .1, 1], rough: .6, wetAff: .6 }, cast: false }); }
}

// ---------- characters ----------
function charRes(glb, targetH) { const k = targetH / glb.height; return k; }
const boyHeadTrack = [[0, -.12], [1.8, -.18], [2.4, -.34], [4.0, -.3], [4.6, -.42], [7.6, -.4], [7.95, .32], [9.2, .36], [9.6, -.5], [12.9, -.42], [13.3, .38], [18.0, .35], [18.4, -.2], [22.0, -.3], [22.8, -.35], [24.8, -.1], [25.2, .22], [27.5, .25], [28, .1], [30.6, .15], [31, -.38], [32.6, -.38], [33.3, -.1], [36.3, -.4], [36.9, -.5], [38.2, -.62], [40.4, -.55], [41, -.2], [44, -.1], [45, -.12], [47.9, -.1]];
const boyYawTrack = [[0, .15], [2, .1], [4.5, -.2], [7.6, -.1], [9.5, .2], [13, 0], [22, .15], [33, -.25], [38, 0], [47.9, .0]];
const boyArmsUp = t => win(t, 38.25, 41.2, .35, .55) * 2.55 + win(t, 44.8, 47.9, .5, .01) * .0;
const womanForward = t => win(t, 7.1, 9.0, .25, .3) * 1.15;
function actBoy(t) {
  const pitch = track(t, boyHeadTrack), yaw = track(t, boyYawTrack);
  const sn = win(t, 2.4, 4.3, .2, .2) + win(t, 18.4, 21.5, .3, .4) + win(t, 30.9, 32.6, .15, .2); const bob = Math.sin(t * 13) * .045 * sn + Math.sin(t * 6.5) * .02 * sn;
  const o = {};
  o['mixamorig:Head'] = qm(qx(pitch * .6 + bob), qy(yaw * .6), qz(Math.sin(t * .7) * .02)); o['mixamorig:Neck'] = qm(qx(pitch * .4), qy(yaw * .4));
  o['mixamorig:Spine1'] = qx(-sn * .05 + pitch * .15); const au = boyArmsUp(t);
  if (au > 0.001) { o['mixamorig:LeftArm'] = qz(au); o['mixamorig:RightArm'] = qz(-au); }
  return o;
}
function actWoman(t) {
  const o = {}; const f = womanForward(t); const pitch = track(t, [[0, -.1], [6, -.35], [9.5, -.4], [13, -.1], [20, -.12], [33, -.25], [38, -.45], [47, -.2]]), yaw = track(t, [[0, .35], [8, .55], [14, .4], [30, .5], [40, .3], [47, .4]]);
  o['mixamorig:Head'] = qm(qx(pitch * .6), qy(yaw * .5)); o['mixamorig:Neck'] = qm(qx(pitch * .4), qy(yaw * .3));
  if (f > .001) { o['mixamorig:RightArm'] = qm(qx(-f), qz(-f * .25)); o['mixamorig:RightForeArm'] = qx(-f * .5); }
  const pt = win(t, 9.6, 11.4, .4, .4); if (pt > 0) { o['mixamorig:LeftArm'] = qm(qx(-pt * 1.1), qz(pt * 1.3)); o['mixamorig:LeftForeArm'] = qx(-pt * .3); }
  return o;
}
function actMan(t) {
  const o = {}; const pitch = track(t, [[0, -.12], [6, -.3], [9.5, -.45], [13, -.1], [24.8, .0], [25.4, .3], [27.4, .3], [28, -.15], [33, -.2], [38, -.5], [47, -.15]]), yaw = track(t, [[0, -.35], [8, -.5], [14, -.3], [26, -.2], [30, -.45], [40, -.3], [47, -.35]]);
  o['mixamorig:Head'] = qm(qx(pitch * .6), qy(yaw * .5)); o['mixamorig:Neck'] = qm(qx(pitch * .4), qy(yaw * .3));
  const sh = win(t, 25.3, 27.5, .3, .35); if (sh > 0) { o['mixamorig:RightArm'] = qm(qx(-sh * .9), qz(-sh * .5)); o['mixamorig:RightForeArm'] = qx(-sh * .5); o['mixamorig:LeftArm'] = qm(qx(-sh * .5), qz(sh * .45)); o['mixamorig:LeftForeArm'] = qx(-sh * .45); }
  const au = win(t, 38.6, 41.0, .4, .5) * 1.2; if (au > .001) { o['mixamorig:RightArm'] = qm(o['mixamorig:RightArm'] || Q.ID, qz(-au * .0)); o['mixamorig:LeftArm'] = qz(au * 0.0); }
  return o;
}
const CLS = (p) => { const n = p.name, m = p.mesh; if (/Hair/i.test(m) && !/Face/.test(m)) return 3; if (/Eye_whites/.test(n)) return 4; if (/Eyes_brows/.test(n)) return 4; if (/Mouth/.test(n)) return 5; if (/Skin/.test(n)) return 0; if (/shoes|Sole/.test(n)) return 2; return 1; };

// ---------- timing / subtitles ----------
function buildSubs(T) {
  const subs = [];
  for (const ch of T.chunks) {
    const raw = ch.words; let cards = [], cur = [], len = 0;
    raw.forEach((w, i) => { cur.push(w); len += w.length; const end = /[,.?…!:]$/.test(w); const last = i === raw.length - 1; if (last || (cur.length >= 3) || (cur.length === 2 && len > 9) || (cur.length >= 2 && end) || (end && cur.length >= 1 && len > 6)) { cards.push(cur); cur = []; len = 0; } });
    const tot = cards.reduce((a, c) => a + c.join(' ').replace(/[^A-Za-z]/g, '').length + 1.5, 0); let t0 = ch.s; const dur = ch.e - ch.s;
    cards.forEach(c => { const txt = c.join(' ').toLowerCase().replace(/[,.:]/g, '').replace(/…/g, '…'); const l = c.join(' ').replace(/[^A-Za-z]/g, '').length + 1.5; const d = dur * l / tot; subs.push([t0, t0 + d, txt]); t0 += d; });
  }
  return subs;
}

// ---------- environment timeline ----------
function envAt(t) {
  const storm = track(t, [[0, .62], [8, .70], [16, .80], [30, .88], [38, .96], [47.9, .92]]);
  const rain = track(t, [[0, 0], [6.3, 0], [6.6, .02], [9, .035], [13, .08], [14.5, .16], [30, .2], [34, .16], [37, .3], [39.5, .9], [41, 1.0], [47.9, .85]]);
  const wet = track(t, [[0, 0], [6.5, 0], [13, .08], [18, .22], [30, .4], [37, .58], [42, 1.0], [47.9, 1.0]]);
  const spots = track(t, [[0, 0], [6.4, 0], [6.5, .01], [9, .08], [13, .22], [18, .5], [30, .85], [37, 1.0]]);
  const lerp3 = (a, b) => [mix(a[0], b[0], storm), mix(a[1], b[1], storm), mix(a[2], b[2], storm)];
  const dusk = sstep(43.5, 47.9, t);
  const S = { time: t, storm, rain, wet, spots, sunDir: SUN };
  S.skyTop = lerp3([.20, .36, .66], [.10, .125, .17]); S.skyHor = lerp3([.66, .74, .84], [.33, .36, .40]);
  S.skyAmb = lerp3([.62, .72, .92], [.34, .38, .45]); S.gnd = lerp3([.24, .18, .12], [.14, .115, .09]);
  S.sunCol = lerp3([3.4, 3.0, 2.5], [.95, .92, .90]); S.fogCol = lerp3([.66, .74, .84], [.34, .37, .41]);
  for (let i = 0; i < 3; i++) { S.skyTop[i] = mix(S.skyTop[i], [.10, .10, .17][i], dusk * .55); S.skyHor[i] = mix(S.skyHor[i], [.50, .38, .34][i], dusk * .5); S.sunCol[i] = mix(S.sunCol[i], [1.2, .78, .5][i], dusk * .55); S.skyAmb[i] *= 1 - dusk * .25; S.fogCol[i] = mix(S.fogCol[i], [.40, .34, .34][i], dusk * .45); }
  S.fog = .011 + storm * .004; S.exposure = 1.05 + dusk * .05; S.sat = 1.02;
  return S;
}

// ---------- shots ----------
function buildShots() {
  const b = CH.boy, w = CH.woman, m = CH.man; const bp = b.pos, wp = w.pos, mp = m.pos; const bh = b.hgt, wh = w.hgt, mh = m.hgt;
  const hB = [bp[0], bh * .86, bp[2]], hW = [wp[0], wh * .9, wp[2]], hM = [mp[0], mh * .9, mp[2]];
  const blk = BLOCK; const bc = [blk.x, blk.h * .55, blk.z + blk.d / 2];
  // pos0,pos1,tgt0,tgt1,fov0,fov1, aper, shadowExtent
  const S = (t0, t1, p0, p1, g0, g1, f0, f1, aper = .25, E = 7, focus = null) => ({ t0, t1, p0, p1, g0, g1, f0, f1, aper, E, focus });
  const sh = [
    S(0, 2.43, [1.8, 1.75, 11.5], [.9, 1.5, 6.8], [.3, 1.05, 0], [.1, 1.05, 0], 42, 38, .12, 9),
    S(2.43, 4.43, [.55, 1.05, 1.55], [.38, 1.12, 1.15], [bp[0], bh * .92, bp[2]], [bp[0], bh * .92, bp[2]], 30, 26, .7, 4),
    S(4.43, 6.37, [-3.2, 1.0, 5.2], [-2.0, 1.2, 4.6], [bp[0], bh * .75, bp[2]], [bp[0] + .1, bh * .8, bp[2]], 40, 38, .3, 6),
    S(6.37, 7.28, [bp[0] + .5, .28, bp[2] + 1.6], [bp[0] + .35, .13, bp[2] + 1.1], [bp[0], .02, bp[2] + .5], [bp[0] + .1, .015, bp[2] + .55], 34, 28, .9, 3),
    S(7.28, 7.93, [wp[0] + 3.3, wh * .85, wp[2] + 3.4], [wp[0] + 2.3, wh * .88, wp[2] + 2.7], [wp[0] + .3, wh * .75, wp[2]], [wp[0] + .3, wh * .75, wp[2]], 36, 32, .45, 5),
    S(7.93, 9.47, [bp[0] + 1.1, bh * .35, bp[2] + 3.0], [bp[0] + .4, bh * .30, bp[2] + 2.2], [bp[0], bh * .15, bp[2]], [bp[0], bh * .12, bp[2]], 34, 30, .6, 4),
    S(9.47, 13.16, [-2.5, 1.5, 9], [-.5, 2.0, 12.5], [0, 2.8, -4], [0, 4.2, -5], 46, 52, .08, 10),
    S(13.16, 15.1, [bp[0] + 1.2, .14, bp[2] + 1.6], [bp[0] + .95, .1, bp[2] + 1.15], [bp[0] + .4, .05, bp[2] + .5], [bp[0] + .5, .02, bp[2] + .45], 32, 24, 1.1, 2.5),
    S(15.1, 18.15, [blk.x + .2, 1.0, blk.z + 3.3], [blk.x - .15, .75, blk.z + 2.6], bc, [bc[0] - .5, .78, bc[2]], 38, 30, .5, 5),
    S(18.15, 22.55, [blk.x + .9, 1.6, blk.z + 3.4], [bp[0] + 2.0, 1.25, bp[2] + 3.4], [blk.x, 1.4, blk.z], [bp[0] + .2, bh * .85, bp[2]], 40, 34, .5, 6),
    S(22.55, 25.03, [-1.6, 1.4, 5.0], [-.9, 1.5, 4.2], [bp[0], bh * .8, bp[2]], [bp[0], bh * .95, bp[2]], 38, 32, .4, 5),
    S(25.03, 27.75, [mp[0] - 2.0, mh * .7, mp[2] + 3.6], [mp[0] - 1.0, mh * .8, mp[2] + 2.9], [mp[0], mh * .62, mp[2]], [mp[0], mh * .65, mp[2]], 36, 30, .5, 5),
    S(27.75, 30.95, [.5, .55, 4.6], [-.3, .7, 3.4], [bp[0], 1.1, bp[2]], [bp[0] - .4, 1.0, bp[2]], 38, 34, .45, 5),
    S(30.95, 33.17, [bp[0] + .5, bh * .95, bp[2] + 1.35], [bp[0] + .35, bh * .93, bp[2] + 1.05], [bp[0], bh * .86, bp[2]], [bp[0], bh * .85, bp[2]], 28, 24, .9, 2.5),
    S(33.17, 36.82, [.4, 1.5, 8.2], [1.6, 1.7, 7.0], [.2, 1.0, 0], [.3, 1.0, 0], 40, 36, .15, 8),
    S(36.82, 38.19, [bp[0] - .3, bh * .78, bp[2] + 1.3], [bp[0] - .1, bh * .85, bp[2] + 1.0], [bp[0], bh * .86, bp[2]], [bp[0], bh * .88, bp[2]], 30, 27, .65, 4),
    S(38.19, 42.15, [-2.4, 1.25, 4.8], [-1.3, 1.15, 4.1], [bp[0], bh * .7, bp[2]], [bp[0], bh * .8, bp[2]], 44, 40, .3, 6),
    S(42.15, 44.39, [-1.2, 1.4, 5.6], [-.3, 1.8, 6.5], [0, 1.5, 0], [0, 1.9, -1], 38, 42, .2, 7),
    S(44.39, 47.95, [1.0, 1.0, 5.4], [.45, 1.1, 4.3], [bp[0], bh * .9, bp[2]], [bp[0], bh * .9, bp[2]], 36, 30, .5, 5),
  ];
  return sh;
}
function camAt(t) {
  let sh = SHOTS.find(s => t >= s.t0 && t < s.t1) || SHOTS[SHOTS.length - 1]; const p = clamp((t - sh.t0) / (sh.t1 - sh.t0), 0, 1); const u = p * .5 + (p * p * (3 - 2 * p)) * .5;
  let pos = V3.lerp(sh.p0, sh.p1, u), tgt = V3.lerp(sh.g0, sh.g1, u); const fov = mix(sh.f0, sh.f1, u);
  const sw = .006; pos = [pos[0] + Math.sin(t * 1.3) * sw + Math.sin(t * 3.7) * sw * .5, pos[1] + Math.sin(t * 1.1 + 1) * sw, pos[2] + Math.sin(t * .9 + 2) * sw]; tgt = [tgt[0] + Math.sin(t * 1.9 + 3) * sw * .5, tgt[1] + Math.sin(t * 1.5) * sw * .5, tgt[2]];
  return { pos, tgt, fov: fov * Math.PI / 180, aper: sh.aper, E: sh.E, focus: sh.focus || V3.len(V3.sub(tgt, pos)) };
}

// ---------- particles ----------
function emitRain(S, cam) {
  const I = S.rain; if (I <= 0.001) return; const f = V3.norm(V3.sub(cam.tgt, cam.pos)); const N = 9000; const BX = 30, BH = 15; const sp = 9.0, wind = [0.9, 0, 0.35];
  const tn = Math.tan(cam.fov / 2) * (W / H); const t = S.time;
  for (let i = 0; i < N; i++) {
    if (hash1(i * 1.37) > I) continue;
    let x = hash1(i + .11) * BX, z = hash1(i + .53) * BX, y = hash1(i + .97) * BH; x = ((x - cam.pos[0]) % BX + BX) % BX - BX / 2 + cam.pos[0]; z = ((z - cam.pos[2]) % BX + BX) % BX - BX / 2 + cam.pos[2];
    const ph = ((y - sp * t) % BH + BH) % BH; y = ph; x += wind[0] * (BH - ph) / sp * 1.0; z += wind[2] * (BH - ph) / sp;
    const dx = x - cam.pos[0], dy = y - cam.pos[1], dz = z - cam.pos[2]; const zf = dx * f[0] + dy * f[1] + dz * f[2]; if (zf < .35 || zf > 28) continue;
    const dd = Math.hypot(dx, dy, dz); if (Math.abs(dx * (-f[2]) + dz * f[0]) > zf * tn * 1.25 + .6) continue;
    const L = .16 + .12 * hash1(i * 3.3), wd = Math.max(.011, dd * .0011); const a = (.22 + .2 * hash1(i * 5.1)) * Math.min(1, .35 + I);
    const bright = mix(.62, 1.0, S.storm) * .8; spr(x, y, z, wind[0], -sp, wind[2], wd, L, .70 * a * bright + .1 * a, .78 * a * bright + .1 * a, .88 * a * bright + .1 * a, a * .55, 1);
  }
}
function emitSplashes(S, cam) {
  const I = S.rain; if (I <= .001) return; const t = S.time; const N = 1100;
  for (let i = 0; i < N; i++) {
    if (hash1(i * 2.11 + .3) > I) continue; const per = .55 + .6 * hash1(i * 1.7), off = hash1(i * 3.9) * per; const ph = ((t + off) % per) / per; const lt = .55; if (ph > lt) continue;
    const cx = cam.tgt[0], cz = cam.tgt[2]; const rx = (hash1(i * 4.3) - .5) * 14, rz = (hash1(i * 6.7) - .5) * 14; const x = cx + rx, z = cz + rz; const y = .006; const q = ph / lt; const k = Math.floor((t + off) / per);
    const jx = (hash2(i, k) - .5) * .8, jz = (hash2(i, k + 9) - .5) * .8; const px = x + jx, pz = z + jz;
    const a = (1 - q) * .14 * Math.min(1, S.wet * 1.6 + .1);
    spr(px, y, pz, 0, 0, 0, .02 + q * .15, 0, .75, .8, .88, a * .9, 2);
    for (let d = 0; d < 3; d++) { const ang = hash2(i + d * 17, k) * 6.283, v = .5 + hash2(i + d * 5, k + 3) * .6; const tt = q * lt * per; const sx = px + Math.cos(ang) * v * tt * .5, sz = pz + Math.sin(ang) * v * tt * .5, sy = y + v * 1.3 * tt - 4.9 * tt * tt; if (sy > y) spr(sx, sy, sz, 0, 0, 0, .012, .012, .8, .84, .92, .35 * (1 - q), 4); }
  }
}
function emitAerosol(S, cam) {
  const t = S.time; const A = 14.3, B = 34.6; if (t < A) return; const fade = sstep(A, A + .8, t) * (1 - sstep(B - 2, B, t));
  const n = 380;
  const blkVis = BLOCK && BLOCK.vis > .01;
  for (let i = 0; i < n; i++) {
    const life = 3.2 + hash1(i * 1.9) * 2.4, off = hash1(i * 3.7) * life; const age = ((t - A + off) % life); const q = age / life; const k = Math.floor((t - A + off) / life);
    const inBlock = i % 2 === 0 && t < 25.2; let x, z, y0;
    if (inBlock) { x = BLOCK.x + (hash2(i, k) - .5) * (BLOCK.w - .3); z = BLOCK.z + (hash2(i, k + 5) - .5) * (BLOCK.d - .3); y0 = BLOCK.h + .005; }
    else { const ang = hash2(i, k + 2) * 6.283, rr = hash2(i, k + 8) * 3.6; x = CH.boy.pos[0] + Math.cos(ang) * rr + .4; z = CH.boy.pos[2] + Math.sin(ang) * rr * .8 + .6; y0 = .02; }
    const sp = .12 + .22 * hash2(i, k + 4); let y = y0 + age * sp + q * q * .35; const swx = Math.sin(t * .9 + i) * .08 * q + Math.sin(age * 1.8 + i * 2) * .06, swz = Math.cos(t * .8 + i * 1.3) * .08 * q;
    // drift toward boy's face in the second half
    let px = x + swx, pz = z + swz; if (!inBlock) { const bt = sstep(18.5, 31, t) * q; const bx = CH.boy.pos[0], bz = CH.boy.pos[2] + .12; px = mix(px, bx, bt * .85); pz = mix(pz, bz, bt * .85); y = mix(y, CH.boy.hgt * .86 + Math.sin(i) * .03, bt * .8 * smooth01(q)); }
    const cd = Math.hypot(px - cam.pos[0], y - cam.pos[1], pz - cam.pos[2]); const al = Math.sin(q * Math.PI) * fade * sstep(.7, 2.2, cd) * .75; if (al < .01) continue; const sz = (.030 + .04 * hash1(i * 7.1)) * (1 + q);
    spr(px, y, pz, 0, 0, 0, sz, sz, 1.0 * al * .9, .82 * al * .9, .35 * al * .9, .0, 0); if (i % 4 === 0) spr(px, y, pz, 0, 0, 0, sz * 3.4, sz * 3.4, .5 * al * .22, .42 * al * .22, .2 * al * .22, .0, 3);
  }
}
const smooth01 = x => x * x * (3 - 2 * x);
function emitNose(S, cam) { /* aroma stream converges into nostrils while sniffing (30.95-33.2) */
  const t = S.time; if (t < 30.9 || t > 33.3) return; const n = 120, hp = CH.boy.noseWorld; if (!hp) return; const g = sstep(30.9, 31.3, t) * (1 - sstep(32.9, 33.3, t));
  for (let i = 0; i < n; i++) { const life = 1.0 + hash1(i * 2.3) * .8, off = hash1(i * 5.1) * life; const age = (t - 30.9 + off) % life; const q = age / life; const k = Math.floor((t - 30.9 + off) / life); const sx = hp[0] + (hash2(i, k) - .5) * 1.0, sy = hp[1] + (hash2(i, k + 4) - .3) * .55 - .1, sz = hp[2] + .5 + hash2(i, k + 8) * .7; const e = smooth01(q); const px = mix(sx, hp[0], e) + Math.sin(i + age * 6) * .02 * (1 - q), py = mix(sy, hp[1], e), pz = mix(sz, hp[2], e); const al = Math.sin(q * Math.PI) * g; if (al < .01) continue; const sz2 = .025 * (1 - q * .5) + .01; spr(px, py, pz, 0, 0, 0, sz2, sz2, 1.0 * al, .8 * al, .3 * al, 0, 0); }
}
function emitDust(S, cam) { // first raindrop puffs on dry soil (6.4-9.4)
  const t = S.time; if (t < 6.35 || t > 9.9) return; const bx = CH.boy.pos[0], bz = CH.boy.pos[2];
  const ev = [[6.45, .45, .55], [6.62, .1, .75], [6.85, .7, .35], [7.1, .3, 1.0], [7.5, .62, .7], [8.0, .35, .2], [8.45, .2, 1.2], [9.0, .8, .9]];
  ev.forEach(([te, dx, dz], i) => { const a = t - te; if (a < 0 || a > 1.2) return; const x = bx + dx - .35, z = bz + dz - .25; const q = a / 1.2; for (let k = 0; k < 14; k++) { const ang = hash2(i, k) * 6.283, v = .09 + hash2(i, k + 3) * .12; const px = x + Math.cos(ang) * v * a * 1.1, pz = z + Math.sin(ang) * v * a * 1.1, py = .012 + Math.sin(a * 3 + k) * .006 + a * .06 * hash2(i, k + 6); spr(px, py, pz, 0, 0, 0, .07 + q * .13, .07 + q * .13, .62 * (1 - q) * .22, .45 * (1 - q) * .22, .33 * (1 - q) * .22, .06 * (1 - q), 3); } if (a < .14) { const k = a / .14; spr(x, .5 * (1 - k) + .01, z, 0, -1, 0, .012, .09, .8, .85, .92, .4 * (1 - k), 1); } });
}

// ---------- draw ----------
function drawScene(S, cam, pass, shVP) {
  const shadow = pass === 'shadow'; const ps = shadow ? R.pShStatic : R.pStatic, pk = shadow ? R.pShSkin : R.pSkin;
  gl.useProgram(ps);
  for (const o of PROPS) { if (shadow && !o.cast) continue; if (o.winGlow) { /* emissive glow window */ }
    if (o.decal) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, DECAL); }
    let mat = o.mat; if (o.winGlow) mat = Object.assign({}, mat, { emis: 1.0 + 1.6 * sstep(42, 46, S.time) + .6 * S.storm });
    drawMeshStatic(ps, o.mesh, o.model, mat, shadow); }
  // block
  if (BLOCK.vis > .001) { const sc = BLOCK.vis, pop = M4.mul(M4.trans(BLOCK.x, 0, BLOCK.z), M4.mul(M4.scale(sc, sc, sc), M4.trans(-BLOCK.x, 0, -BLOCK.z))); for (const o of BLOCK.pieces) { if (shadow && o.cast === false) continue; drawMeshStatic(ps, o.mesh, M4.mul(pop, o.model), o.mat, shadow); } }
  // ground (not in shadow)
  if (!shadow) { drawMeshStatic(ps, R.meshes.groundMesh, M4.id(), { mode: 1, col: [.5, .35, .2, 1], rough: .9, wetAff: 0 }, false); }
  gl.useProgram(pk);
  for (const key of ['boy', 'woman', 'man']) { const c = CH[key]; gl.uniformMatrix4fv(pk.L('u_bones'), false, c.glb.bones); um4(pk, 'u_model', c.model); for (const p of c.glb.prims) { setMat(pk, { mode: 6, col: p.col, cls: CLS(p), wetAff: .85 }); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.count, p.type, 0); } }
}
function renderFrame(t) {
  const S = envAt(t); const cam = camAt(t); S.cam = cam.pos;
  BLOCK.vis = ease(clamp((t - 14.85) / .45, 0, 1)) * (1 - ease(clamp((t - 24.9) / .4, 0, 1)));
  // characters
  for (const k of ['boy', 'woman', 'man']) { const c = CH[k]; const ov = c.act(t); const bl = (k === 'boy') ? { name: 'BOY_Wave', time: t, w: win(t, 45.6, 47.95, .3, .01) * 0 } : null; c.glb.pose(c.idle, t * (k === 'boy' ? 1 : 1.07) + c.phase, ov, bl); }
  { const c = CH.boy; const hp = c.glb.nodePos('mixamorig:Head'); const w4 = V3.add([c.pos[0], 0, c.pos[2]], V3.mul(hp, c.k)); const yw = c.yaw; const rot = (v) => [v[0] * Math.cos(yw) + v[2] * Math.sin(yw), v[1], -v[0] * Math.sin(yw) + v[2] * Math.cos(yw)]; const head = c.glb.nodePos('mixamorig:Head'); const hm = c.glb.glob[c.glb.byName['mixamorig:Head']]; const fwd = [hm[8], hm[9], hm[10]]; const nl = V3.add(rot(V3.mul(head, c.k)), [c.pos[0], 0, c.pos[2]]); c.noseWorld = [nl[0] + V3.norm(fwd)[0] * .09 * c.k, nl[1] + .03 * c.k, nl[2] + V3.norm(fwd)[2] * .09 * c.k]; }
  // shadow VP
  const ctr = [cam.tgt[0], 0, cam.tgt[2]]; const lp = V3.add(ctr, V3.mul(SUN, 60)); const lv = M4.lookAt(lp, ctr, [0, 1, 0]); const lproj = M4.ortho(-cam.E, cam.E, -cam.E, cam.E, 1, 130); const shM = M4.mul(lproj, lv);
  // pass: shadow
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.shFbo); gl.viewport(0, 0, R.SH, R.SH); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, R.dummyDepth);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2.5, 4); gl.disable(gl.CULL_FACE);
  for (const p of [R.pShStatic, R.pShSkin]) { gl.useProgram(p); um4(p, 'u_vp', shM); u1f(p, 'u_time', S.time); }
  drawScene(S, cam, 'shadow'); gl.disable(gl.POLYGON_OFFSET_FILL);
  // main
  const proj = M4.persp(cam.fov, W / H, .05, 1200); const view = M4.lookAt(cam.pos, cam.tgt, [0, 1, 0]); const vp = M4.mul(proj, view);
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.msFbo); gl.viewport(0, 0, W, H); gl.clearColor(S.fogCol[0], S.fogCol[1], S.fogCol[2], 2000); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true);
  gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, R.shTex); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, R.soil); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, R.grassT);
  for (const p of [R.pStatic, R.pSkin]) { gl.useProgram(p); setSceneUniforms(p, S); um4(p, 'u_vp', vp); um4(p, 'u_shM', shM); u1i(p, 'u_sh', 5); u1i(p, 'u_soil', 6); u1i(p, 'u_grassT', 7); u1i(p, 'u_decal', 4); u1f(p, 'u_shTexel', 1 / R.SH); }
  drawScene(S, cam, 'main');
  // grass
  gl.useProgram(R.pGrass); um4(R.pGrass, 'u_vp', vp); u3(R.pGrass, 'u_cam', cam.pos); u1f(R.pGrass, 'u_time', S.time); u1f(R.pGrass, 'u_wet', S.wet); u1f(R.pGrass, 'u_storm', S.storm); u1f(R.pGrass, 'u_wind', 1.2 + S.storm * 2.2); u3(R.pGrass, 'u_sunDir', SUN); u3(R.pGrass, 'u_sunCol', S.sunCol); u3(R.pGrass, 'u_skyAmb', S.skyAmb); u3(R.pGrass, 'u_gnd', S.gnd); u3(R.pGrass, 'u_fogCol', S.fogCol); u1f(R.pGrass, 'u_fog', S.fog); u1f(R.pGrass, 'u_rain', S.rain);
  gl.bindVertexArray(R.fsVao);
  for (const [fx, fz, sx, sz, n, seed, hm] of GRASSF) { u4(R.pGrass, 'u_field', [fx, fz, sx, sz]); u1f(R.pGrass, 'u_seed', seed); u1f(R.pGrass, 'u_hmul', hm); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, n); }
  // sky
  gl.useProgram(R.pSky); um4(R.pSky, 'u_vp', vp); u3(R.pSky, 'u_cam', cam.pos); u3(R.pSky, 'u_sunDir', SUN); u3(R.pSky, 'u_sunCol', S.sunCol); u3(R.pSky, 'u_skyTop', S.skyTop); u3(R.pSky, 'u_skyHor', S.skyHor); u3(R.pSky, 'u_fogCol', S.fogCol); u1f(R.pSky, 'u_time', S.time); u1f(R.pSky, 'u_storm', S.storm); u1f(R.pSky, 'u_rain', S.rain);
  gl.bindVertexArray(R.skyMesh.vao); gl.drawElements(gl.TRIANGLES, R.skyMesh.count, R.skyMesh.type, 0);
  // sprites
  sprReset(); emitDust(S, cam); emitAerosol(S, cam); emitNose(S, cam); emitSplashes(S, cam); emitRain(S, cam);
  if (R.sprN > 0) {
    gl.useProgram(R.pSpr); um4(R.pSpr, 'u_vp', vp); u3(R.pSpr, 'u_cam', cam.pos); u3(R.pSpr, 'u_right', [view[0], view[4], view[8]]); u3(R.pSpr, 'u_up', [view[1], view[5], view[9]]); u1f(R.pSpr, 'u_fog', S.fog);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.colorMask(true, true, true, false); gl.depthMask(false);
    gl.bindVertexArray(R.sprVao); gl.bindBuffer(gl.ARRAY_BUFFER, R.sprBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, R.sprData, 0, R.sprN * 13); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, R.sprN);
    gl.disable(gl.BLEND); gl.colorMask(true, true, true, true); gl.depthMask(true);
  }
  // resolve
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.msFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.hdr.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  // post
  gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(R.fsVao);
  const pass = (prog, rt, tex, fn) => { gl.bindFramebuffer(gl.FRAMEBUFFER, rt ? rt.f : null); gl.viewport(0, 0, rt ? rt.w : W, rt ? rt.h : H); gl.useProgram(prog); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); u1i(prog, 'u_t', 0); if (fn) fn(prog); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  pass(R.pBright, R.b0a, R.hdr.t, p => u1f(p, 'u_thr', 1.1));
  const blur = (a, b, w, h) => { pass(R.pBlur, b, a.t, p => u2(p, 'u_dir', [1 / w, 0])); pass(R.pBlur, a, b.t, p => u2(p, 'u_dir', [0, 1 / h])); };
  blur(R.b0a, R.b0b, W / 2, H / 2); pass(R.pDown, R.b1a, R.b0a.t); blur(R.b1a, R.b1b, W / 4, H / 4); pass(R.pDown, R.b2a, R.b1a.t); blur(R.b2a, R.b2b, W / 8, H / 8); blur(R.b2a, R.b2b, W / 8, H / 8);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.useProgram(R.pPost);
  [[R.hdr.t, 0, 'u_hdr'], [R.b0a.t, 1, 'u_b0'], [R.b1a.t, 2, 'u_b1'], [R.b2a.t, 3, 'u_b2']].forEach(([tx, u, n]) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, tx); u1i(R.pPost, n, u); });
  u2(R.pPost, 'u_px', [1 / W, 1 / H]); u1f(R.pPost, 'u_focus', cam.focus); u1f(R.pPost, 'u_aper', cam.aper); u1f(R.pPost, 'u_time', t); u1f(R.pPost, 'u_bloom', .55); u1f(R.pPost, 'u_exposure', S.exposure); u1f(R.pPost, 'u_sat', S.sat); u3(R.pPost, 'u_tint', [1.0, 1.0, 1.02]);
  u1f(R.pPost, 'u_fade', Math.min(1, t / .35) * Math.min(1, (47.95 - t) / .01 + 1)); gl.drawArrays(gl.TRIANGLES, 0, 3);
  // overlays
  const sub = SUBS.find(s => t >= s[0] && t < s[1]); const se = document.getElementById('sub'); se.textContent = sub ? sub[2] : '';
  const lab = LABS.find(l => t >= l[0] && t < l[1]); const le = document.getElementById('lab'); if (lab) { le.style.display = 'block'; le.textContent = lab[2]; le.style.background = lab[3] === 'blue' ? 'rgba(25,95,200,.94)' : 'rgba(205,28,28,.94)'; const a = Math.min(1, (t - lab[0]) / .12, (lab[1] - t) / .1); le.style.opacity = clamp(a, 0, 1); le.style.top = (lab[4] || 21) + '%'; } else le.style.display = 'none';
  return true;
}
let GRASSF = [];
async function init() {
  initRenderer();
  // ground mesh
  R.meshes.groundMesh = (() => { const b = new MB(); const n = 6; const S0 = 600; b.v([-S0, 0, -S0], [0, 1, 0], [0, 0]); b.v([S0, 0, -S0], [0, 1, 0], [1, 0]); b.v([S0, 0, S0], [0, 1, 0], [1, 1]); b.v([-S0, 0, S0], [0, 1, 0], [0, 1]); b.quad(0, 3, 2, 1); return b.build(); })();
  const [boy, woman, man] = await Promise.all(['boy.glb', 'woman.glb', 'man.glb'].map(loadGLB));
  const mk = (glb, pos, yaw, H, act, idle, ph) => { const k = H / glb.height; const model = M4.mul(M4.trans(pos[0], 0, pos[2]), M4.mul(M4.rotY(yaw), M4.scale(k, k, k))); return { glb, pos, yaw, k, hgt: glb.height * k, model, act, idle, phase: ph }; };
  CH.boy = mk(boy, [pathX(0.2) - .15, 0, .2], -.12, 1.28, actBoy, 'BOY_Idle', 0);
  CH.woman = mk(woman, [pathX(0) - 1.35, 0, -.45], .55, 1.62, actWoman, 'WOMAN_Idle', .5);
  CH.man = mk(man, [pathX(0) + 1.25, 0, -.55], -.5, 1.75, actMan, 'MAN_Idle', 1.1);
  console.log('heights', boy.height, woman.height, man.height, 'ymin', boy.ymin);
  buildWorld();
  GRASSF = [[-20, -34, 40, 52, 130000, 1.0, 1.0], [-5.5, -5, 11, 11, 150000, 7.0, 1.0], [-2, 2.5, 9, 8, 60000, 13.0, 1.1]];
  SHOTS = buildShots(); const T = await (await fetch('timing.json')).json(); TIMING = T; SUBS = buildSubs(T);
  LABS = [[15.2, 17.9, 'NAIK KE UDARA', 'red'], [18.4, 22.3, 'SALAH SATUNYA: GEOSMIN', 'red'], [22.7, 24.6, 'PETRICHOR', 'red'], [27.85, 30.8, 'DILEPAS KE UDARA', 'blue'], [42.2, 44.0, 'PETRICHOR', 'red']];
  window.renderFrame = renderFrame; window.dbg = { CH, R };
  return true;
}
window.ready = init();
