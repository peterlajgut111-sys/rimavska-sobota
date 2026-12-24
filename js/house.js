// The 3D parts of the photographed houses: where they stand, their roofs,
// dormers, balconies, awnings and the little tower on the old town hall.
import * as THREE from '../vendor/three.module.min.js';
import { FACADES } from './facades.js';

const C = h => new THREE.Color(h);

const frame = face => {
  const [ax, az] = face.a, [bx, bz] = face.b, L = Math.hypot(bx - ax, bz - az);
  const tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx;       // n points at the square
  return {
    L, nx, nz, yaw: Math.atan2(nx, nz),
    // u along the wall, d metres behind the front line
    P: (u, d, y) => [ax + tx * L * u - nx * d, y, az + tz * L * u - nz * d],
    local: (x, z) => [((x - ax) * tx + (z - az) * tz) / L, (x - ax) * nx + (z - az) * nz]
  };
};

export function frontOffset(face, polys) {
  const f = frame(face);
  let far = 0;
  for (const p of polys) for (const [x, z] of p) {
    const [s, d] = f.local(x, z);
    if (s > -.05 && s < 1.05 && d < 1.5) far = Math.max(far, d);
  }
  return far + .07;
}

export function photoSites(town) {
  const byId = new Map(town.buildings.map(b => [b.id, b]));
  return FACADES.flatMap(spec => {
    const buildings = spec.ways.map(id => byId.get(id)).filter(Boolean);
    if (!buildings.length) return [];
    let hi = -1e9;
    for (const b of buildings) for (const [x, z] of b.p) hi = Math.max(hi, town.terrain.surface(x, z));
    const offset = new Map(spec.faces.map(f => [f, frontOffset(f, buildings.map(b => b.p))]));
    return [{ spec, buildings, hi, top: hi + spec.h, offset }];
  });
}

export function houseExtras(site, solid, roofs, terrain, snow) {
  const { spec, top } = site, face = spec.faces[0], f = frame(face), { L, P, yaw } = f;
  const off = site.offset.get(face);
  const white = c => snow ? C(c).lerp(C('#eef1f5'), .82) : C(c);
  const roof = white(spec.roof), wall = C(spec.wall);

  let back = 0;
  for (const b of site.buildings) for (const [x, z] of b.p) {
    const [s, d] = f.local(x, z);
    if (s > -.1 && s < 1.1) back = Math.max(back, -d);
  }
  const D = Math.min(12, Math.max(6, back)), rise = spec.rise ?? Math.min(3.6, D * .4);
  // a gable or parapet in the photo must not be cut through by the eaves
  const lip = face.parts.some(p => p.crown) ? -.05 : .3;
  const dF = -(off + lip), ridge = top + rise, eave = top - .02;
  const slope = d => eave + (ridge - eave) * (d - dF) / (D / 2 - dF);
  const hip = spec.hip ?? ['1', '2', '7', '19'].includes(spec.no);
  const i0 = hip ? Math.min(D / 2, L * .35) / L : 0, i1 = 1 - i0;
  const A = P(i0, D / 2, ridge), B = P(i1, D / 2, ridge);
  roofs.quad(P(0, dF, eave), P(1, dF, eave), B, A, roof);
  roofs.quad(P(1, D, eave), P(0, D, eave), A, B, roof);
  for (const [u, R] of [[0, A], [1, B]]) {
    if (hip) roofs.tri(P(u, dF, eave), P(u, D, eave), R, roof);
    else roofs.tri(P(u, 0, top), P(u, D, top), R, wall);
  }

  if (spec.dormers) {
    const { n } = spec.dormers, dwall = C(spec.dormers.wall), droof = white(spec.dormers.roof);
    const w = Math.min(1.25, L * .92 / n * .66), dd = .7, hw = (w / 2 + .09) / L;
    for (let i = 0; i < n; i++) {
      const u = .04 + .92 * (i + .5) / n, yb = slope(dd) - .12, ye = yb + 1.15, yr = ye + .48;
      const box = (d, y, bw, bh, bd, col) => { const p = P(u, d, y); solid.box(p[0], p[1], p[2], bw, bh, bd, col, yaw); };
      box(dd + .65, yb, w, 1.15, 1.3, dwall);
      box(dd - .02, yb + .2, w * .66, .82, .05, C('#2b3644'));
      box(dd - .05, yb + .2, .05, .82, .04, C('#e9e6dd'));
      box(dd - .05, yb + .68, w * .66, .05, .04, C('#e9e6dd'));
      const front = dd - .14, rear = dd + 1.7;
      roofs.quad(P(u - hw, front, ye), P(u, front, yr), P(u, rear, yr), P(u - hw, rear, ye), droof);
      roofs.quad(P(u, front, yr), P(u + hw, front, ye), P(u + hw, rear, ye), P(u, rear, yr), droof);
      roofs.tri(P(u - hw, dd, ye), P(u + hw, dd, ye), P(u, dd, yr - .06), dwall);
    }
  }

  const ground = u => { const p = P(u, -off, 0); return terrain.surface(p[0], p[2]); };
  const height = (u, v) => ground(u) + v * (top - ground(u));
  for (const b of spec.balconies || []) {
    const [u0, u1] = b.u, mid = (u0 + u1) / 2, w = (u1 - u0) * L, y = height(mid, b.v), iron = C('#191a1c');
    const box = (u, d, yy, bw, bh, bd, col) => { const p = P(u, -(off + d), yy); solid.box(p[0], p[1], p[2], bw, bh, bd, col, yaw); };
    box(mid, .32, y - .16, w, .16, .64, C('#cfc8b8'));
    box(mid, .62, y + .88, w, .06, .05, iron);
    for (let k = 0, n = Math.round(w / .2); k <= n; k++) box(u0 + (u1 - u0) * k / n, .62, y, .03, .9, .03, iron);
    for (const u of [u0, u1]) box(u, .31, y + .88, .05, .06, .62, iron);
  }

  for (const a of spec.awnings || []) {
    const [u0, u1] = a.u, col = white(a.c), out = -(off + a.depth);
    const yw = height((u0 + u1) / 2, a.v), ye = yw - .55;
    roofs.quad(P(u0, -off, yw), P(u1, -off, yw), P(u1, out, ye), P(u0, out, ye), col);
    roofs.quad(P(u0, out, ye), P(u1, out, ye), P(u1, out, ye - .26), P(u0, out, ye - .26), col);
    if (a.depth > 2) for (let k = 0; k <= 4; k++) {
      const u = u0 + (u1 - u0) * k / 4, p = P(u, out + .1, ground(u));
      solid.box(p[0], p[1], p[2], .09, ye - p[1], .09, C('#3a2c22'));
    }
  }

  if (spec.belfry) {
    const y = ridge - .5, p = P(spec.belfry.u, D / 2, y);
    solid.box(p[0], y, p[2], 1.9, 1.7, 1.9, C('#6a4a36'), yaw);
    for (let k = 0; k < 4; k++) solid.box(p[0], y + .5 + k * .25, p[2], 2, .07, 2, C('#2c1f17'), yaw);
    solid.box(p[0], y + 1.7, p[2], 2.4, .18, 2.4, C('#4d3528'), yaw);
    roofs.pyramid(p[0], y + 1.88, p[2], 1.7, 1, 4, white(spec.roof), -yaw + Math.PI / 4);
  }
}
