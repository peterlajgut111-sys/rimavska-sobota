// Builds the three measured churches: coloured solids first, the real photos laid over them.
import * as THREE from '../vendor/three.module.min.js';
import { CHURCHES, frame, local, uvOf, stageQuads, spireTris, inTower } from './churches.js';
import { findPhotos, loadImage, photoKey } from './photos.js';

const C = h => new THREE.Color(h);
const PROUD = .05;                      // how far the photo floats in front of its wall
export const churchOf = b => CHURCHES.find(c => c.id === b.id);

function placing(c, terrain) {
  const f = frame(c), [gx, gz] = f.at(0, 1.5), g = terrain.surface(gx, gz);
  const W = (u, h, d) => { const [x, z] = f.at(u, d); return [x, g + h, z]; };
  return { f, g, W };
}

// stage walls pushed outwards from the tower axis
function stage(c, s, push) {
  return stageQuads(c, s).map(q => {
    const [a, b] = q.p, du = b[0] - a[0], dd = b[2] - a[2], L = Math.hypot(du, dd);
    const nu = -dd / L, nd = du / L;
    return { uv: q.uv, p: q.p.map(([u, h, d]) => [u + nu * push, h, d + nd * push]) };
  });
}

// a panel outline as triangles in local coordinates, plus its mirror image if it has one
function panelShapes(c, p, push) {
  const pts = p.outline.map(pt => local(c, p, pt));
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(v => new THREE.Vector2(v[0], v[1])), []);
  return (p.mirror ? [1, -1] : [1]).map(side => {
    const pos = pts.map(([u, h]) => [u * side, h, p.d + push]);
    const faces = tris.map(([i, j, k]) => {
      const A = pos[i], B = pos[j], D = pos[k];
      const front = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]) > 0;
      return front ? [i, j, k] : [i, k, j];
    });
    return { pos, faces, side };
  });
}

/* ---------- walls with windows ---------- */
function sideWalls(c, b, walls, g, f, h) {
  const trim = C(c.trim), glass = C('#2e3946'), frames = C(c.frames), inset = c.inset && C(c.inset);
  const win = c.windows;
  for (let i = 0; i < b.p.length; i++) {
    const p = b.p[i], q = b.p[(i + 1) % b.p.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < .2 || inTower(c, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) continue;
    const tx = (q[0] - p[0]) / L, tz = (q[1] - p[1]) / L, nx = -tz, nz = tx;
    const P = (s, y, out) => [p[0] + tx * s + nx * out, g + y, p[1] + tz * s + nz * out];
    const face = (s0, s1, y0, y1, out, col) => walls.quad(P(s0, y0, out), P(s1, y0, out), P(s1, y1, out), P(s0, y1, out), col);
    const halfDisc = (s, y, r, out, col) => {
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI, a2 = (k + 1) / 8 * Math.PI;
        walls.tri(P(s, y, out), P(s + Math.cos(a) * r, y + Math.sin(a) * r, out), P(s + Math.cos(a2) * r, y + Math.sin(a2) * r, out), col);
      }
    };
    face(0, L, -1.5, h, 0, C(c.wall));
    if (L < 4 || nx * f.out[0] + nz * f.out[1] > .85) continue;       // the front wears the photo
    face(0, L, -.5, 1, .06, C('#b9b4a8'));
    face(0, L, h - .55, h, .16, trim);
    face(0, .7, 1, h - .55, .1, trim);
    face(L - .7, L, 1, h - .55, .1, trim);
    const n = L < win.w + 3 ? 0 : Math.max(1, Math.round((L - 1.4) / win.every));
    if (!n) { if (inset) face(1.2, L - 1.2, 1.6, h - 1.2, .03, inset); continue; }
    const bay = (L - 1.4) / n, spring = win.sill + win.h - win.w / 2;
    for (let k = 0; k < n; k++) {
      const s = .7 + bay * (k + .5), r = win.w / 2;
      if (inset) {                                                    // the yellow fields between the white pilasters
        const edge = r + .7;
        if (bay / 2 - .3 > edge) { face(s - bay / 2 + .3, s - edge, 1.6, h - 1.2, .03, inset); face(s + edge, s + bay / 2 - .3, 1.6, h - 1.2, .03, inset); }
      }
      if (k) face(.7 + bay * k - .3, .7 + bay * k + .3, 1, h - .55, .1, trim);
      face(s - r - .2, s + r + .2, win.sill - .25, spring, .07, trim);
      halfDisc(s, spring, r + .2, .07, trim);
      face(s - r, s + r, win.sill, spring, .1, glass);
      halfDisc(s, spring, r, .1, glass);
      face(s - .05, s + .05, win.sill, spring + r - .05, .12, frames);
      for (let y = win.sill + .7; y < spring + .1; y += .75) face(s - r, s + r, y, y + .08, .12, frames);
    }
  }
}

/* ---------- roofs ---------- */
function roofs(c, out, W, col) {
  for (const r of c.roofs) {
    const mid = (r.u0 + r.u1) / 2, half = (r.u1 - r.u0) / 2, inset = Math.min(half * .8, (r.front - r.back) / 2 - .2);
    const front = r.front + (r.hipFront ? .35 : 0), back = r.back - (r.hipBack ? .35 : 0);
    const A = W(r.u0 - .35, r.h, front), B = W(r.u1 + .35, r.h, front), D = W(r.u1 + .35, r.h, back), E = W(r.u0 - .35, r.h, back);
    const RF = W(mid, r.h + r.rise, r.hipFront ? r.front - inset : r.front), RB = W(mid, r.h + r.rise, r.hipBack ? r.back + inset : r.back);
    out.quad(B, D, RB, RF, col);
    out.quad(E, A, RF, RB, col);
    out.tri(A, B, RF, r.hipFront ? col : C(c.wall));
    out.tri(D, E, RB, r.hipBack ? col : C(c.wall));
  }
}

export function churchSolids(c, b, walls, roofGeo, terrain, snow) {
  const { f, g, W } = placing(c, terrain), trim = C(c.trim), tower = C(c.tower);
  const roofCol = C(snow ? '#e3e7ea' : c.roof), h = Math.max(...c.roofs.map(r => r.h));
  sideWalls(c, b, walls, g, f, h);
  roofs(c, roofGeo, W, roofCol);
  for (const s of c.stages) for (const q of stage(c, s, 0)) walls.quad(...q.p.map(p => W(...p)), tower);
  // the top of every stage, so the steps between them are closed
  for (const s of c.stages) {
    const top = stageQuads(c, s).map(q => q.p[3]);
    for (let k = 1; k + 1 < top.length; k++) roofGeo.tri(W(...top[0]), W(...top[k]), W(...top[k + 1]), trim);
  }
  const spire = C(snow ? '#c4c9cd' : c.spire.color);
  for (const t of spireTris(c)) walls.tri(...t.map(p => W(...p)), spire);
  // gable walls: front, back and rim
  for (const p of c.panels) {
    const thick = p.d < -1 ? .7 : .05;
    for (const s of panelShapes(c, p, 0)) {
      for (const [i, j, k] of s.faces) {
        walls.tri(W(...s.pos[i]), W(...s.pos[j]), W(...s.pos[k]), tower);
        if (thick > .1) walls.tri(...[i, k, j].map(n => W(s.pos[n][0], s.pos[n][1], s.pos[n][2] - thick)), C(c.wall));
      }
      if (thick > .1) for (let i = 0; i < s.pos.length; i++) {
        const a = s.pos[i], d = s.pos[(i + 1) % s.pos.length];
        roofGeo.quad(W(a[0], a[1], a[2]), W(d[0], d[1], d[2]), W(d[0], d[1], d[2] - thick), W(a[0], a[1], a[2] - thick), trim);
      }
    }
  }
  const top = c.spire.profile.at(-1);
  const tip = (c.ground - top[0]) / c.sy, axis = -(c.stages[0].x1 - c.stages[0].x0) / c.sx / 2;
  const [cx, cy, cz] = W(0, tip, axis), yaw = Math.atan2(f.out[0], f.out[1]);
  if (c.spire.cross) { walls.box(cx, cy - .1, cz, .12, 1.3, .12, C('#2b2b2b'), yaw); walls.box(cx, cy + .7, cz, .75, .1, .1, C('#2b2b2b'), yaw); }
  if (c.pinnacles) {
    const s = c.stages.at(-1), w = (s.x1 - s.x0) / c.sx - .5, y0 = (c.ground - c.pinnacles.y1) / c.sy, y1 = (c.ground - c.pinnacles.y0) / c.sy;
    for (const [du, dd] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [x, y, z] = W(du * w / 2, y0, axis + dd * w / 2);
      walls.box(x, y, z, .6, .5, .6, trim, yaw);
      walls.pyramid(x, y + .5, z, .42, y1 - y0 + .4, 4, C(c.pinnacles.color), yaw + Math.PI / 4);
    }
  }
  for (const k of c.skirts || []) {            // the little porch roof
    const half = k.width / c.sx / 2, y0 = (c.ground - k.y1) / c.sy, y1 = (c.ground - k.y0) / c.sy, col = C(k.color);
    const L0 = W(-half - .15, y0, k.out), R0 = W(half + .15, y0, k.out), L1 = W(-half + .7, y1, .08), R1 = W(half - .7, y1, .08);
    roofGeo.quad(L0, R0, R1, L1, col);
    roofGeo.tri(L0, L1, W(-half, y0, 0), col);
    roofGeo.tri(R0, W(half, y0, 0), R1, col);
  }
}

/* ---------- the photographs ---------- */
function photoTexture(c, img) {
  const [x0, y0, x1, y1] = c.region, sw = (x1 - x0) * img.width, sh = (y1 - y0) * img.height, k = Math.min(1, 1600 / Math.max(sw, sh));
  const cv = document.createElement('canvas');
  cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
  const g = cv.getContext('2d');
  g.drawImage(img, x0 * img.width, y0 * img.height, sw, sh, 0, 0, cv.width, cv.height);
  const px = cv.width / c.size[0], py = cv.height / c.size[1];
  for (const p of c.panels) for (const r of p.paint || []) {
    g.fillStyle = r.c;
    g.fillRect(r.x0 * px, r.y0 * py, (r.x1 - r.x0) * px, (r.y1 - r.y0) * py);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

export async function churchPhotos(group, terrain, onCredit) {
  const info = await findPhotos(CHURCHES);
  await Promise.all(CHURCHES.map(async c => {
    const found = info.get(photoKey(c));
    if (!found) return;
    const tex = photoTexture(c, await loadImage(found.url));
    const { W } = placing(c, terrain), pos = [], uv = [];
    const add = (p, t) => { pos.push(...W(...p)); uv.push(...t); };
    for (const s of c.stages) for (const q of stage(c, s, PROUD)) for (const i of [0, 1, 2, 0, 2, 3]) add(q.p[i], q.uv[i]);
    for (const p of c.panels) for (const s of panelShapes(c, p, PROUD)) for (const f of s.faces) for (const i of f) add(s.pos[i], uvOf(c, ...p.outline[i]));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    mat.color = group.userData.tint;           // one shared colour, so night falls on late photos too
    group.add(new THREE.Mesh(geo, mat));
    onCredit(found);
  })).catch(e => console.warn('church photos:', e.message));
}
