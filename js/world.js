// Builds the visible 3D town, chunk by chunk around the player.
import * as THREE from '../vendor/three.module.min.js';
import { CHUNK, ck, chunkOf, centroid, inPoly, segDist, isDrivable } from './features.js';
import { BOUNDS } from './data.js';
import { photoSites, houseExtras } from './house.js';
import { hangPhotos } from './photos.js';
import { churchOf, churchSolids, churchPhotos } from './church3d.js';
import { SQUARE, PAVING, SPRUCES, BROADLEAVES, inSquare, nearSquare, bandLines, houseSide, rowAlong, squareLamps } from './square.js';

const C = h => new THREE.Color(h);
const rnd = seed => { let s = (seed % 2147483646 + 2147483646) % 2147483646 + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; };
const month = new Date().getMonth();
export const WINTER = month >= 10 || month <= 2;
const CHRISTMAS = month === 11 || (month === 0 && new Date().getDate() < 7);

/* ---------- geometry accumulator ---------- */
const squareRoad = s => s.r.type === 'residential' && nearSquare(s.a[0], s.a[1]) && nearSquare(s.b[0], s.b[1]);

class Geo {
  constructor(uv = false) { this.p = []; this.c = []; this.u = uv ? [] : null; }
  tri(a, b, c, col, ua, ub, uc) {
    this.p.push(...a, ...b, ...c);
    this.c.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
    if (this.u) this.u.push(...(ua || [0, 0]), ...(ub || [0, 0]), ...(uc || [0, 0]));
  }
  quad(a, b, c, d, col, ua, ub, uc, ud) { this.tri(a, b, c, col, ua, ub, uc); this.tri(a, c, d, col, ua, uc, ud); }
  // quad whose front face always points up
  flat(a, b, c, d, col) {
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
    if (up) this.quad(a, b, c, d, col); else this.quad(a, d, c, b, col);
  }
  cap(pts, y, col) {
    const faces = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const [i, j, k] of faces) {
      const A = [pts[i][0], y, pts[i][1]], B = [pts[j][0], y, pts[j][1]], D = [pts[k][0], y, pts[k][1]];
      const up = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]) > 0;
      if (up) this.tri(A, B, D, col); else this.tri(A, D, B, col);
    }
  }
  box(x, y, z, w, h, d, col, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
    const a = w / 2, b = d / 2;
    this.quad(P(-a, 0, b), P(a, 0, b), P(a, h, b), P(-a, h, b), col);
    this.quad(P(a, 0, -b), P(-a, 0, -b), P(-a, h, -b), P(a, h, -b), col);
    this.quad(P(a, 0, b), P(a, 0, -b), P(a, h, -b), P(a, h, b), col);
    this.quad(P(-a, 0, -b), P(-a, 0, b), P(-a, h, b), P(-a, h, -b), col);
    this.quad(P(-a, h, b), P(a, h, b), P(a, h, -b), P(-a, h, -b), col);
  }
  pyramid(x, y, z, r, h, n, col, rot = Math.PI / 4) {
    for (let i = 0; i < n; i++) {
      const a = rot + i / n * Math.PI * 2, b = rot + (i + 1) / n * Math.PI * 2;
      this.tri([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x, y + h, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], col);
    }
  }
  ball(x, y, z, r, col) {
    const v = new THREE.IcosahedronGeometry(r, 1).attributes.position;
    for (let i = 0; i < v.count; i += 3) this.tri(...[0, 1, 2].map(k => [x + v.getX(i + k), y + v.getY(i + k), z + v.getZ(i + k)]), col);
  }
  mesh(mat) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}

/* ---------- facade textures: 4 windows x 4 floors = 12 m x 12 m ---------- */
function facade(style) {
  const S = 256, cell = S / 4;
  const day = document.createElement('canvas'), night = document.createElement('canvas');
  day.width = day.height = night.width = night.height = S;
  const g = day.getContext('2d'), n = night.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
  n.fillStyle = '#000'; n.fillRect(0, 0, S, S);
  const r = rnd(style.length * 977 + 13);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,80,70,${r() * .07})`; g.fillRect(r() * S, r() * S, 2 + r() * 5, 1 + r() * 3); }
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
    const x = fx * cell, y = fy * cell;
    let w = 24, h = 34;
    if (style === 'panel') { w = 40; h = 30; g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, y, 2, cell); g.fillRect(x, y + cell - 2, cell, 2); if (fx % 2) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 8, y + 44, 48, 14); } }
    if (style === 'plain') { if (fx % 2 || fy % 2 === 0) continue; w = 44; h = 20; }
    const wx = x + (cell - w) / 2, wy = y + 14;
    if (style === 'historic') { g.fillStyle = '#d9d2c4'; g.fillRect(wx - 6, wy - 9, w + 12, 7); g.fillRect(wx - 3, wy - 3, w + 6, h + 9); g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, y + cell - 4, cell, 4); }
    g.fillStyle = style === 'house' ? '#f4f1ea' : '#e8e8e8'; g.fillRect(wx - 2, wy - 2, w + 4, h + 4);
    const gr = g.createLinearGradient(wx, wy, wx + w, wy + h);
    gr.addColorStop(0, '#54677a'); gr.addColorStop(.55, '#2b3846'); gr.addColorStop(1, '#3f5163');
    g.fillStyle = gr; g.fillRect(wx, wy, w, h);
    g.fillStyle = '#ddd'; g.fillRect(wx + w / 2 - 1, wy, 2, h); g.fillRect(wx, wy + h * .33, w, 1.5);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(wx - 3, wy + h + 2, w + 6, 3);
    if (r() < .42) { n.fillStyle = r() < .8 ? '#ffc56b' : '#cfe2ff'; n.fillRect(wx, wy, w, h); n.fillStyle = '#000'; n.fillRect(wx + w / 2 - 1, wy, 2, h); }
  }
  const tex = cv => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  return new THREE.MeshLambertMaterial({ map: tex(day), emissiveMap: tex(night), emissive: 0x000000, vertexColors: true });
}

const PALETTE = {
  house: ['#e9ddc3', '#f0e6d2', '#d9c29a', '#e7c9a6', '#f3efe6', '#cfd8c4', '#e8b98f', '#d7d2c8', '#f1dc9a'],
  historic: ['#e9d3a1', '#e8c3a0', '#d9e0c9', '#f0e3c0', '#d8b4a0', '#cdd9e0', '#f2ead9', '#e3b879'],
  panel: ['#dcd7cc', '#e8cfa8', '#c9d6c3', '#e6b9a0', '#bfd0dc', '#efe6c8', '#d9a87e'],
  plain: ['#cfcac0', '#bdbfc2', '#d8d0bc', '#b9b0a2', '#e2ded4']
};
const ROOFS = ['#b85a38', '#a84a30', '#c06a45', '#8a4a36', '#5f5c5a', '#93382c', '#b0674a'];

// smallest rectangle around a footprint
function obb(p) {
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < .5) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of p) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) best = { A, ux, uz, u: (u0 + u1) / 2, v: (v0 + v1) / 2, L: (u1 - u0) / 2, W: (v1 - v0) / 2 };
  }
  if (!best) return null;
  let { ux, uz, u, v, L, W } = best;
  const cx = u * ux - v * uz, cz = u * uz + v * ux;
  if (W > L) { [L, W] = [W, L]; [ux, uz] = [-uz, ux]; }
  return { cx, cz, ux, uz, L, W, A: best.A };
}

function classify(b) {
  const t = b.t, type = t.building, levels = parseFloat(t['building:levels']), H = parseFloat(t.height);
  const r = rnd(b.id), d = Math.hypot(b.x, b.z);
  const church = ['church', 'chapel', 'cathedral'].includes(type) || t.amenity === 'place_of_worship';
  let style, lv, roof;
  if (['industrial', 'warehouse', 'retail', 'commercial', 'supermarket', 'hangar', 'garage', 'garages', 'shed', 'service', 'roof', 'carport', 'hut'].includes(type) || t.shop === 'supermarket') {
    style = 'plain'; lv = ['garage', 'garages', 'shed', 'carport', 'hut', 'service', 'roof'].includes(type) ? .85 : 1.6; roof = 'flat';
  } else if (['apartments', 'dormitory'].includes(type) || levels >= 4) {
    style = 'panel'; lv = levels || (d < 250 ? 3 : b.a > 280 ? 5 + (r() * 3 | 0) : 3); roof = d < 250 ? 'hip' : 'flat';
  } else if (d < 230 && b.a > 60) {
    style = 'historic'; lv = levels || (r() < .75 ? 2 : 3); roof = 'hip';
  } else if (['school', 'kindergarten', 'hospital', 'public', 'civic', 'government', 'office', 'hotel'].includes(type) || t.amenity === 'school' || t.amenity === 'hospital') {
    style = 'historic'; lv = levels || (b.a > 500 ? 3 : 2); roof = b.a > 900 ? 'flat' : 'hip';
  } else if (b.a < 320) {
    style = 'house'; lv = levels || (b.a < 35 ? .9 : r() < .7 ? 1.3 : 2); roof = 'gable';
  } else {
    style = 'plain'; lv = levels || (b.a > 1500 ? 2.4 : 2); roof = 'flat';
  }
  const shape = t['roof:shape'];
  if (shape === 'flat') roof = 'flat'; else if (shape === 'gabled') roof = 'gable'; else if (shape === 'hipped' || shape === 'pyramidal') roof = 'hip';
  const h = H || lv * 3 + .4;
  const pal = PALETTE[style];
  const wall = C(t['building:colour'] && /^#|^[a-z]+$/i.test(t['building:colour']) ? t['building:colour'] : pal[r() * pal.length | 0]);
  const roofCol = t['roof:colour'] ? C(t['roof:colour']) : null;
  return { church, style, h, roof, wall, roofCol, r };
}

export class World {
  constructor(scene, town, ortho) {
    this.scene = scene; this.town = town; this.ortho = ortho;
    this.live = new Map(); this.pending = new Set();
    this.snow = false;
    this.radius = 2;
    this.mats = {
      house: facade('house'), historic: facade('historic'), panel: facade('panel'), plain: facade('plain'),
      solid: new THREE.MeshLambertMaterial({ vertexColors: true }),
      roof: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      road: new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      water: new THREE.MeshPhongMaterial({ color: 0x3d6674, shininess: 90, specular: 0x99bbcc, transparent: true, opacity: .9, side: THREE.DoubleSide }),
      pool: new THREE.MeshPhongMaterial({ color: 0x36b6c9, shininess: 80, side: THREE.DoubleSide }),
      lamp: new THREE.MeshBasicMaterial({ color: 0x777777 }),
      xmas: new THREE.MeshBasicMaterial({ vertexColors: true })
    };
    this.treeGeo = makeTreeGeos();
    // houses on the square that wear a real photograph
    this.sites = photoSites(town);
    this.photoWay = new Map(this.sites.flatMap(s => s.buildings.map(b => [b.id, s])));
    this.photos = new THREE.Group(); scene.add(this.photos);
    this.photos.userData.tint = new THREE.Color(1, 1, 1);
    this.credits = []; this.overcast = 0;
    const credit = c => this.credits.push(c);
    hangPhotos(this.photos, this.sites, town.terrain, credit).catch(e => console.warn('photos:', e.message));
    churchPhotos(this.photos, town.terrain, credit).catch(e => console.warn('photos:', e.message));
    this.static = new THREE.Group(); scene.add(this.static);
    this.buildStatic();
  }

  setNight(f) {
    for (const k of ['house', 'historic', 'panel', 'plain']) this.mats[k].emissive.setScalar(f * .9);
    this.mats.lamp.color.setRGB(.25 + f * .75, .25 + f * .6, .25 + f * .2);
    const day = (1 - f * .74) * (1 - this.overcast * .16);
    this.photos.userData.tint.setRGB(day, day, day * (1 + f * .12));
  }
  setSnow(v) {
    if (v === this.snow) return;
    this.snow = v;
    for (const k of [...this.live.keys()]) this.drop(k);
    this.dispose(this.static);
    this.static.clear(); this.buildStatic();
  }

  /* ----- things visible from anywhere: far hills, churches, Christmas tree ----- */
  buildStatic() {
    const T = this.town.terrain, S = 80;
    const nx = Math.ceil((BOUNDS.maxX - BOUNDS.minX) / S), nz = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) / S);
    const forests = this.town.areas.filter(a => a.kind === 'forest');
    const colAt = (x, z) => {
      if (this.snow) return forests.some(a => inPoly(x, z, a.p)) ? C('#8d9291') : C('#dfe5ea');
      if (forests.some(a => inPoly(x, z, a.p))) return C(WINTER ? '#4d4538' : '#345229');
      const k = rnd(Math.round(x * 7 + z * 131))();
      return C(WINTER ? (k < .5 ? '#77704e' : '#6a6247') : (k < .5 ? '#748a45' : '#8c9150'));
    };
    const far = new Geo();
    const V = (i, j) => { const x = BOUNDS.minX + i * S, z = BOUNDS.minZ + j * S; return [x, T.raw(x, z) - 7, z]; };
    for (let j = -12; j < nz + 12; j++) for (let i = -12; i < nx + 12; i++) {
      const a = V(i, j), b = V(i, j + 1), c = V(i + 1, j + 1), d = V(i + 1, j);
      if (i < 0 || j < 0 || i >= nx || j >= nz) for (const v of [a, b, c, d]) v[1] += Math.max(0, Math.hypot(v[0], v[2]) - 4200) * .06;
      far.quad(a, b, c, d, colAt(a[0] + S / 2, a[2] + S / 2));
    }
    this.static.add(far.mesh(this.mats.solid));

    const churches = new Geo(), roofs = new Geo();
    for (const b of this.town.buildings) if (classify(b).church) this.church(b, churches, roofs);
    const m1 = churches.mesh(this.mats.solid), m2 = roofs.mesh(this.mats.roof);
    if (m1) this.static.add(m1);
    if (m2) this.static.add(m2);
    if (CHRISTMAS) this.christmasTree();
    this.slides();
    if (!this.ortho.ok) this.squarePaving();   // a real aerial photo, when it loads, is better
  }
  squarePaving() {
    // same 10 m grid and triangle split as the chunk ground, so the two surfaces stay parallel
    const step = CHUNK / 20, xs = SQUARE.map(p => p[0]), zs = SQUARE.map(p => p[1]);
    const pad = 5;
    const x0 = Math.floor((Math.min(...xs) - pad) / step) * step, x1 = Math.ceil((Math.max(...xs) + pad) / step) * step;
    const z0 = Math.floor((Math.min(...zs) - pad) / step) * step, z1 = Math.ceil((Math.max(...zs) + pad) / step) * step;
    const L = Math.max(x1 - x0, z1 - z0), S = 2048, k = S / L;
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d');
    const P = ([x, z]) => [(x - x0) * k, (z - z0) * k];
    const path = p => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...P(q))); g.closePath(); };
    const r = rnd(1848);
    const setts = base => {            // a tile of individual stones
      const t = document.createElement('canvas'); t.width = t.height = 128;
      const c = t.getContext('2d');
      c.fillStyle = base; c.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 4) for (let x = (y % 8 ? 2 : 0); x < 128; x += 4) {
        c.fillStyle = r() < .5 ? `rgba(0,0,0,${.04 + r() * .18})` : `rgba(255,255,255,${r() * .14})`;
        c.fillRect(x, y, 3, 3);
      }
      return g.createPattern(t, 'repeat');
    };
    g.save(); path(SQUARE); g.clip();
    g.fillStyle = setts(PAVING.base); g.fillRect(0, 0, S, S);
    g.strokeStyle = setts(PAVING.light); g.lineWidth = PAVING.band * k * 1.5;
    for (const [a, b] of bandLines()) { g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); }
    for (const a of this.town.areas) {      // lawns and car parks lie on top of the paving
      const lawn = a.kind === 'grass' || a.kind === 'village_green';
      if (!lawn && a.kind !== 'parking') continue;
      path(a.p);
      g.fillStyle = lawn ? (WINTER ? '#737a48' : '#6f9a41') : 'rgba(30,30,34,.3)'; g.fill();
      g.strokeStyle = lawn ? '#c4beb2' : '#a9a499'; g.lineWidth = .3 * k; g.stroke();
    }
    g.restore();
    g.strokeStyle = setts('#63615c'); g.lineCap = 'round';   // the darker cobbled roads round the edge
    for (const road of this.town.roads) for (let i = 1; i < road.p.length; i++) {
      const s = { r: road, a: road.p[i - 1], b: road.p[i] };
      if (!squareRoad(s)) continue;
      g.lineWidth = road.w * k; g.beginPath(); g.moveTo(...P(s.a)); g.lineTo(...P(s.b)); g.stroke();
    }
    if (this.snow) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(233,238,244,.8)'; g.fillRect(0, 0, S, S); }

    const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step), pos = [], uv = [], idx = [];
    for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) {
      const x = x0 + a * step, z = z0 + b * step;
      pos.push(x, this.town.terrain.surface(x, z) + .03, z); uv.push((x - x0) / L, 1 - (z - z0) / L);
    }
    for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
      const p = b * (nx + 1) + a;
      idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mesh.userData.own = true;
    this.static.add(mesh);
  }

  church(b, walls, roofs) {
    const known = churchOf(b);
    if (known) return churchSolids(known, b, walls, roofs, this.town.terrain, this.snow);
    const o = obb(b.p); if (!o) return;
    const t = b.t, T = this.town.terrain;
    const d = (t.denomination || '') + ' ' + (t.name || '');
    const reformed = /reform|calvin|kalv/i.test(d), evang = /luther|evanj|evangel/i.test(d);
    const small = b.a < 140 || t.building === 'chapel';
    const y = T.surface(b.x, b.z) - .2;
    // colours taken from photographs of the three churches
    const wall = C(reformed ? '#dfc08a' : evang ? '#eceae3' : '#ecd288'), trim = C('#f7f4ea');
    const towerWall = reformed ? C('#e6e3da') : wall;
    const roofC = C(this.snow ? '#e3e7ea' : reformed ? '#b5603c' : '#c2603a');
    const h = small ? 4.5 : Math.min(13, 7 + o.W * .5);
    for (let i = 0; i < b.p.length; i++) {
      const p = b.p[i], q = b.p[(i + 1) % b.p.length];
      walls.quad([p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + h, q[1]], [p[0], y + h, p[1]], wall);
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.floor(l / 4.5);
      const nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l, yaw = Math.atan2(nx, nz);
      for (let k = 0; k < n && !small; k++) {
        const u = (k + .5) / n, x = p[0] + (q[0] - p[0]) * u + nx * .06, z = p[1] + (q[1] - p[1]) * u + nz * .06;
        walls.box(x, y + h * .28, z, 1.25, h * .5, .12, C('#35404e'), yaw);
        walls.box(x, y + h * .78, z, 1.55, .3, .2, trim, yaw);
      }
    }
    roofs.cap(b.p, y + h, roofC);
    const U = (u, v, yy) => [o.cx + o.ux * u - o.uz * v, yy, o.cz + o.uz * u + o.ux * v];
    const rh = o.W * (reformed ? 1 : .8), L = o.L + .3, W = o.W + .4, yr = y + h + .02;
    roofs.quad(U(-L, -W, yr), U(L, -W, yr), U(L * .96, 0, yr + rh), U(-L * .96, 0, yr + rh), roofC);
    roofs.quad(U(L, W, yr), U(-L, W, yr), U(-L * .96, 0, yr + rh), U(L * .96, 0, yr + rh), roofC);
    roofs.tri(U(L, -W, yr), U(L, W, yr), U(L * .96, 0, yr + rh), wall);
    roofs.tri(U(-L, W, yr), U(-L, -W, yr), U(-L * .96, 0, yr + rh), wall);
    if (small) { walls.pyramid(b.x, y + h + rh, b.z, .5, 2.2, 4, C('#444')); return; }
    // tower at the end that faces the main square
    const end = (o.ux * -o.cx + o.uz * -o.cz) > 0 ? 1 : -1;
    const s = Math.max(4.6, Math.min(8, o.W * 1.05));
    const tx = o.cx + o.ux * (o.L - s / 2 + .6) * end, tz = o.cz + o.uz * (o.L - s / 2 + .6) * end;
    const yaw = Math.atan2(o.ux, o.uz);
    const th = h + (reformed ? 17 : 15);
    walls.box(tx, y, tz, s, th, s, towerWall, yaw);
    for (let k = 0; k < 4 && !reformed; k++) { const a = yaw + Math.PI / 4 + k * Math.PI / 2; walls.box(tx + Math.sin(a) * s * .68, y, tz + Math.cos(a) * s * .68, .5, th, .5, trim, yaw); }
    for (const yy of [h, th - 6, th - .3]) walls.box(tx, y + yy, tz, s + .5, .35, s + .5, trim, yaw);
    for (let k = 0; k < 4; k++) {
      const a = yaw + k * Math.PI / 2, ex = Math.sin(a), ez = Math.cos(a), off = s / 2 + .05;
      walls.box(tx + ex * off, y + th - 5.2, tz + ez * off, 1.4, 2.6, .12, C('#2f343c'), a);
      walls.box(tx + ex * off, y + th - 2.2, tz + ez * off, 1.5, 1.5, .1, C('#fbf9f2'), a);
      walls.box(tx + ex * (off + .08), y + th - 1.5, tz + ez * (off + .08), .1, .6, .05, C('#222'), a);
      walls.box(tx + ex * (off + .08) + ez * .2, y + th - 1.55, tz + ez * (off + .08) - ex * .2, .45, .1, .05, C('#222'), a);
    }
    const top = y + th;
    if (reformed) {            // slender dark neo-gothic spire
      const spire = C(this.snow ? '#aab3ba' : '#30353b');
      walls.pyramid(tx, top, tz, s * .6, 15, 8, spire, yaw + Math.PI / 8);
      for (let k = 0; k < 4; k++) { const a = yaw + Math.PI / 4 + k * Math.PI / 2; walls.pyramid(tx + Math.sin(a) * s * .62, top, tz + Math.cos(a) * s * .62, .55, 3.6, 4, spire); }
      walls.box(tx, top + 15, tz, .45, .45, .45, C('#d8b24a'));
    } else if (evang) {        // white tower with a stepped white spire
      const white = C('#e4e2da');
      let h0 = top;
      for (const [k, hh] of [[.72, 3.2], [.52, 2.8], [.34, 2.4]]) { walls.box(tx, h0, tz, s * k, hh, s * k, white, yaw); walls.box(tx, h0 + hh, tz, s * k + .4, .25, s * k + .4, trim, yaw); h0 += hh + .25; }
      walls.pyramid(tx, h0, tz, s * .28, 4.5, 8, white);
      walls.box(tx, h0 + 4.3, tz, .14, 1.4, .14, C('#2b2b2b'));
    } else {                   // baroque dark red onion helmet with lantern
      const red = C(this.snow ? '#b98b88' : '#8e3a36');
      walls.pyramid(tx, top, tz, s * .76, 1.6, 8, red, yaw + Math.PI / 8);
      const bulb = (yy, r0, r1, h) => {
        for (let i = 0; i < 8; i++) {
          const a = yaw + Math.PI / 8 + i * Math.PI / 4, b = a + Math.PI / 4;
          const P = (ang, r, hh) => [tx + Math.cos(ang) * r, hh, tz + Math.sin(ang) * r];
          walls.quad(P(a, r0, yy), P(a, r1, yy + h), P(b, r1, yy + h), P(b, r0, yy), red);
        }
      };
      bulb(top + .8, s * .34, s * .52, .9); bulb(top + 1.7, s * .52, s * .46, .8); bulb(top + 2.5, s * .46, s * .16, 1.1);
      walls.box(tx, top + 3.5, tz, s * .24, 1.5, s * .24, red, yaw);
      bulb(top + 5, s * .14, s * .28, .5); bulb(top + 5.5, s * .28, s * .06, 1);
      walls.pyramid(tx, top + 6.4, tz, s * .07, 2, 6, red);
      walls.box(tx, top + 8.2, tz, .1, 1.7, .1, C('#2b2b2b'));
      walls.box(tx, top + 9.3, tz, .85, .1, .1, C('#2b2b2b'), yaw);
    }
  }

  christmasTree() {
    let spot = [0, 0];
    search: for (let r = 6; r < 120; r += 4) for (let a = 0; a < 6.28; a += .5) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const road = this.town.nearestRoad(x, z, true, 9);
      if (!road && !this.town.buildings.some(b => Math.hypot(b.x - x, b.z - z) < 40 && inPoly(x, z, b.p)) && !this.town.collide(x, z, 4)[2]) { spot = [x, z]; break search; }
    }
    const [x, z] = spot, y = this.town.terrain.surface(x, z);
    const g = new Geo(), lights = new Geo();
    g.box(x, y, z, .7, 1.4, .7, C('#5a3d26'));
    for (let i = 0; i < 6; i++) g.pyramid(x, y + 1 + i * 1.35, z, 3.6 - i * .5, 2.6, 10, C('#1f4a2c'), i);
    const r = rnd(24), cols = ['#ffdd55', '#ff4a3c', '#58b8ff', '#fff3c9'];
    for (let i = 0; i < 150; i++) {
      const k = r(), a = r() * 6.28, hh = 1.4 + k * 7.4, rad = 3.45 * (1 - k) + .25;
      lights.box(x + Math.cos(a) * rad, y + hh, z + Math.sin(a) * rad, .14, .14, .14, C(cols[i % 4]));
    }
    lights.pyramid(x, y + 9.6, z, .55, .9, 5, C('#ffe066'));
    this.static.add(g.mesh(this.mats.solid), lights.mesh(this.mats.xmas));
    this.treeSpot = spot;
  }

  slides() {
    const colors = [0x2a7fd0, 0xf2c230, 0xd9452f];
    this.town.slides.forEach((s, i) => {
      const n = s.p.length;
      const pts = s.p.map(([x, z], k) => new THREE.Vector3(x, this.town.terrain.surface(x, z) + 1 + 9 * (1 - k / (n - 1)), z));
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 6, .7, 8), new THREE.MeshLambertMaterial({ color: colors[i % 3] }));
      this.static.add(m);
    });
  }

  /* ----- streaming ----- */
  update(x, z) {
    const [ci, cj] = chunkOf(x, z), R = this.radius;
    const want = [];
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const k = ck(i, j);
      if (!this.live.has(k) && !this.pending.has(k)) want.push([Math.hypot((i + .5) * CHUNK - x, (j + .5) * CHUNK - z), i, j, k]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, k] of want) {
      if (this.pending.size >= 2) break;
      this.pending.add(k);
      this.build(i, j).then(g => {
        this.pending.delete(k);
        if (g.userData.snow !== this.snow) return this.dispose(g);
        this.live.set(k, g); this.scene.add(g);
      }).catch(e => { console.error(e); this.pending.delete(k); });
    }
    for (const k of [...this.live.keys()]) {
      const [i, j] = k.split(',').map(Number);
      if (Math.abs(i - ci) > R + 1 || Math.abs(j - cj) > R + 1) this.drop(k);
    }
  }
  drop(k) { const g = this.live.get(k); this.scene.remove(g); this.dispose(g); this.live.delete(k); }
  dispose(g) {
    g.traverse(o => {
      if (o.isInstancedMesh) { o.dispose(); return; }
      if (o.geometry) o.geometry.dispose();
      if (o.userData.own) { o.material.map.dispose(); o.material.dispose(); }
    });
  }

  async build(i, j) {
    const x0 = i * CHUNK, z0 = j * CHUNK;
    const data = this.town.chunks.get(ck(i, j)) || { buildings: [], roads: [], rivers: [], waters: [], areas: [], pois: [], trees: [], rails: [] };
    const group = new THREE.Group();
    group.userData.snow = this.snow;
    const img = this.ortho.ok ? await this.ortho.image(x0, z0, x0 + CHUNK, z0 + CHUNK, 512) : null;
    const { mesh: ground, ctx, photo } = this.ground(x0, z0, data, img);
    group.add(ground);
    await new Promise(r => setTimeout(r));

    const walls = { house: new Geo(true), historic: new Geo(true), panel: new Geo(true), plain: new Geo(true) };
    const roofs = new Geo(), solid = new Geo(), road = new Geo();
    for (const b of data.buildings) this.building(b, walls, roofs, solid, photo ? ctx : null, x0, z0);
    await new Promise(r => setTimeout(r));
    this.roadsAndRails(data, road);
    const water = new Geo(), pool = new Geo();
    this.water(data, water, pool, x0, z0);
    for (const k in walls) { const m = walls[k].mesh(this.mats[k]); if (m) group.add(m); }
    const lamps = new Geo();
    this.furniture(data, solid, lamps, x0, z0);
    for (const [geo, mat] of [[roofs, this.mats.roof], [solid, this.mats.solid], [road, this.mats.road], [water, this.mats.water], [pool, this.mats.pool], [lamps, this.mats.lamp]]) {
      const m = geo.mesh(mat); if (m) group.add(m);
    }
    this.vegetation(data, group, x0, z0);
    const signs = this.signs(data);
    if (signs) group.add(signs);
    return group;
  }

  ground(x0, z0, data, img) {
    const S = 512, k = S / CHUNK;
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const path = p => { g.beginPath(); p.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo']((x - x0) * k, (z - z0) * k)); g.closePath(); };
    g.fillStyle = WINTER ? '#716c4b' : '#6e8743'; g.fillRect(0, 0, S, S);
    const FILL = {
      residential: WINTER ? '#7d775c' : '#7c8656', industrial: '#8d8a85', commercial: '#97928a', retail: '#97928a',
      farmland: WINTER ? '#7a6248' : '#a89a58', meadow: WINTER ? '#7f7a4c' : '#85a04c', grass: WINTER ? '#737a48' : '#6f9a41',
      park: WINTER ? '#6d7744' : '#5f9140', forest: WINTER ? '#584a37' : '#3f5f2e', scrub: '#62683c', cemetery: '#6a7452',
      village_green: WINTER ? '#737a48' : '#6f9a41', parking: '#63656a', pitch: '#4f8a4a', paved: '#85827e', sports_centre: '#8b9168', allotments: '#7d7a4a'
    };
    for (const a of [...data.areas].sort((p, q) => (p.kind === 'residential' ? 0 : 1) - (q.kind === 'residential' ? 0 : 1))) {
      if (!FILL[a.kind]) continue;
      g.fillStyle = FILL[a.kind]; path(a.p); g.fill();
    }
    const r = rnd((x0 * 7 + z0 * 13) | 0);
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() < .5 ? 'rgba(0,0,0,.09)' : 'rgba(255,240,200,.07)'; g.fillRect(r() * S, r() * S, 2 + r() * 6, 2 + r() * 6); }
    for (const a of data.areas) {      // cobblestones
      if (a.kind !== 'paved') continue;
      g.save(); path(a.p); g.clip();
      for (let y = 0; y < S; y += 3) for (let x = (y % 6 ? 2 : 0); x < S; x += 4) { g.fillStyle = r() < .5 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.08)'; g.fillRect(x, y, 3, 2); }
      g.restore();
    }
    let photo = false;
    if (img) { g.drawImage(img, 0, 0, S, S); img.close(); photo = true; }
    let pix = null;
    if (photo) pix = g.getImageData(0, 0, S, S);
    if (this.snow) { g.fillStyle = 'rgba(233,238,244,.8)'; g.fillRect(0, 0, S, S); }

    const N = 20, step = CHUNK / N, pos = [], uv = [], idx = [];
    for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) {
      const x = x0 + a * step, z = z0 + b * step;
      pos.push(x, this.town.terrain.surface(x, z), z); uv.push(a / N, 1 - b / N);
    }
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      const p = b * (N + 1) + a;
      idx.push(p, p + N + 1, p + 1, p + 1, p + N + 1, p + N + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
    mesh.userData.own = true;
    return { mesh, ctx: pix, photo };
  }

  building(b, walls, roofs, solid, pix, x0, z0) {
    const c = classify(b), site = this.photoWay.get(b.id), T = this.town.terrain;
    if (site) Object.assign(c, { church: false, style: 'historic', h: site.spec.h, wall: C(site.spec.wall), roofCol: C(site.spec.roof), roof: 'hip' });
    if (c.church) return;
    let lo = 1e9, hi = -1e9;
    for (const [x, z] of b.p) { const y = T.surface(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (site) hi = site.hi;
    const base = lo - .2, top = hi + c.h;
    const wall = walls[c.style], n = b.p.length;
    const plinth = C('#8b857a');
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const p = b.p[i], q = b.p[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const floors = Math.max(1, Math.round(c.h / 3)) / 4;
      const bays = l < 2.2 ? 0 : Math.max(1, Math.round(l / 3));
      const u0 = bays ? Math.floor(dist / 3) / 4 : .01, u1 = bays ? u0 + bays / 4 : .02;
      dist += l;
      wall.quad([p[0], hi, p[1]], [q[0], hi, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], c.wall, [u0, 0], [u1, 0], [u1, floors], [u0, floors]);
      solid.quad([p[0], base, p[1]], [q[0], base, q[1]], [q[0], hi, q[1]], [p[0], hi, p[1]], plinth);
    }
    // roof colour: taken from the aerial photo when we have it
    let col = c.roofCol;
    if (!col && pix) col = samplePhoto(pix, b, x0, z0);
    if (!col) col = C(c.roof === 'flat' ? ['#6c6a67', '#7d7a74', '#55565a'][b.id % 3] : ROOFS[b.id % ROOFS.length]);
    if (this.snow) col = col.clone().lerp(C('#eef1f5'), .82);

    if (site) {
      roofs.cap(b.p, top - .04, col.clone().multiplyScalar(.8));
      if (b === site.buildings[0]) houseExtras(site, solid, roofs, T, this.snow);
      return;
    }
    const o = c.roof === 'flat' ? null : obb(b.p);
    roofs.cap(b.p, top, c.roof === 'flat' ? col : c.wall);
    if (c.roof === 'flat') {
      for (let i = 0; i < n; i++) {
        const p = b.p[i], q = b.p[(i + 1) % n];
        solid.quad([p[0], top, p[1]], [q[0], top, q[1]], [q[0], top + .45, q[1]], [p[0], top + .45, p[1]], c.wall);
      }
      if (b.a > 200) solid.box(b.x, top, b.z, 2.4, 1.6, 2.4, C('#9a968d'));
    } else if (o && b.a / o.A > .74) {
      const rh = Math.min(o.W * (c.style === 'house' ? .85 : .55), c.style === 'house' ? 3.6 : 4.5);
      const L = o.L + .35, W = o.W + .4, y = top + .02;
      const U = (u, v, yy) => [o.cx + o.ux * u - o.uz * v, yy, o.cz + o.uz * u + o.ux * v];
      const inset = c.roof === 'hip' ? Math.min(W, L * .85) : 0;
      const A = U(-L + inset, 0, y + rh), B = U(L - inset, 0, y + rh);
      roofs.quad(U(-L, -W, y - .15), U(L, -W, y - .15), B, A, col);
      roofs.quad(U(L, W, y - .15), U(-L, W, y - .15), A, B, col);
      if (c.roof === 'hip') { roofs.tri(U(L, -W, y - .15), U(L, W, y - .15), B, col); roofs.tri(U(-L, W, y - .15), U(-L, -W, y - .15), A, col); }
      else { const e = o.L; roofs.tri(U(e, -o.W, y), U(e, o.W, y), U(e, 0, y + rh - .2), c.wall); roofs.tri(U(-e, o.W, y), U(-e, -o.W, y), U(-e, 0, y + rh - .2), c.wall); }
      if (c.style === 'house' && b.a > 50) { const P = U(L * .35, W * .3, 0); solid.box(P[0], y + rh * .3, P[2], .6, rh * .9, .6, C('#8d4a38')); }
    } else {
      const rh = 2.2, inner = b.p.map(([x, z]) => [x + (b.x - x) * .42, z + (b.z - z) * .42]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        roofs.quad([b.p[i][0], top, b.p[i][1]], [b.p[j][0], top, b.p[j][1]], [inner[j][0], top + rh, inner[j][1]], [inner[i][0], top + rh, inner[i][1]], col);
      }
      roofs.cap(inner, top + rh, col);
    }
    this.details(b, c, solid, hi, top);
  }

  // entrance doors, and the classicist gable on civic buildings
  details(b, c, solid, floor, top) {
    const road = this.town.nearestRoad(b.x, b.z, false, 45);
    if (!road || b.a < 30) return;
    let best = null, bd = 1e9;
    for (let i = 0; i < b.p.length; i++) {
      const p = b.p[i], q = b.p[(i + 1) % b.p.length];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 3) continue;
      const d = Math.hypot((p[0] + q[0]) / 2 - road.x, (p[1] + q[1]) / 2 - road.z);
      if (d < bd) { bd = d; best = [p, q]; }
    }
    if (!best) return;
    const [p, q] = best, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l, yaw = Math.atan2(nx, nz);
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    solid.box(mx + nx * .05, floor, mz + nz * .05, c.style === 'historic' ? 1.9 : 1.2, c.style === 'historic' ? 2.7 : 2.2, .1, C('#4b2f20'), yaw);
    const t = b.t;
    if (l > 14 && (t.amenity === 'townhall' || t.tourism === 'museum' || t.historic || /župn|radnic|múze|gymn/i.test(t.name || ''))) {
      const w = Math.min(10, l * .5), tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
      for (let k = -2; k <= 2; k++) if (k) solid.box(mx + tx * k * w / 4.4 + nx * .25, floor, mz + tz * k * w / 4.4 + nz * .25, .42, top - floor - .2, .35, C('#f5efe0'), yaw);
      const P = (s, y) => [mx + tx * s + nx * .42, y, mz + tz * s + nz * .42];
      solid.tri(P(-w / 2, top), P(w / 2, top), P(0, top + 2.2), C('#f0e8d4'));
      solid.box(mx + nx * .25, top - .3, mz + nz * .25, w + .6, .35, .5, C('#f5efe0'), yaw);
      if (t.amenity === 'townhall') { solid.box(mx - nx * 2, top, mz - nz * 2, 2.4, 4.5, 2.4, c.wall, yaw); solid.pyramid(mx - nx * 2, top + 4.5, mz - nz * 2, 2, 3, 4, C('#5d7f72'), -yaw + Math.PI / 4); }
    }
  }

  roadsAndRails(data, geo) {
    const T = this.town.terrain;
    const ribbon = (a, b, w, col, lift, ha, hb) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (l < .05) return;
      const nx = -dz / l * w / 2, nz = dx / l * w / 2, n = Math.max(1, Math.ceil(l / 4));
      const Y = (x, z, u) => (ha === undefined ? T.surface(x, z) : Math.max(T.surface(x, z), ha + (hb - ha) * u)) + lift;
      let prev = null;
      for (let k = 0; k <= n; k++) {
        const u = k / n, x = a[0] + dx * u, z = a[1] + dz * u;
        const cur = [[x + nx, Y(x + nx, z + nz, u), z + nz], [x, Y(x, z, u), z], [x - nx, Y(x - nx, z - nz, u), z - nz]];
        if (prev) { geo.flat(prev[0], cur[0], cur[1], prev[1], col); geo.flat(prev[1], cur[1], cur[2], prev[2], col); }
        prev = cur;
      }
    };
    const joint = (x, z, r, col, y) => {
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * 6.283, b = (k + 1) / 8 * 6.283;
        const A = [x + Math.cos(a) * r, 0, z + Math.sin(a) * r], B = [x + Math.cos(b) * r, 0, z + Math.sin(b) * r], O = [x, 0, z];
        for (const P of [A, B, O]) P[1] = (y === undefined ? T.surface(P[0], P[2]) : y);
        geo.tri(O, B, A, col);
      }
    };
    const snow = this.snow;
    const COL = {
      road: C(snow ? '#8a8e94' : '#44464b'), service: C(snow ? '#a9adb3' : '#5b5c60'), foot: C(snow ? '#cfd4da' : '#9d968a'),
      walk: C(snow ? '#d5d9de' : '#8f8c86'), ped: C(snow ? '#c9ccd1' : '#b3a795'), track: C(snow ? '#b9bcc0' : '#8a7556'), line: C('#e9e9e2'), setts: C('#66645f'), yellow: C('#d8b328')
    };
    for (const s of data.roads) {
      const r = s.r, t = r.type, foot = ['footway', 'path', 'steps', 'cycleway'].includes(t);
      const onSquare = squareRoad(s);
      const painted = onSquare && !this.ortho.ok;    // then the setts are part of the paving texture
      const col = onSquare && !snow ? COL.setts : foot ? COL.foot : t === 'pedestrian' ? COL.ped : t === 'track' ? COL.track : t === 'service' ? COL.service : COL.road;
      const lift = foot ? .09 : t === 'service' ? .11 : /primary|secondary|trunk/.test(t) ? .17 : .14;
      const town = Math.hypot(s.a[0], s.a[1]) < 1300;
      if (town && !onSquare && /^(primary|secondary|tertiary|residential)$/.test(t) && !r.bridge) {
        const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz) || 1, off = r.w / 2 + .9;
        for (const side of [-1, 1]) {
          const ox = -dz / l * off * side, oz = dx / l * off * side;
          ribbon([s.a[0] + ox, s.a[1] + oz], [s.b[0] + ox, s.b[1] + oz], 1.8, COL.walk, .08);
        }
      }
      if (!painted) ribbon(s.a, s.b, r.w, col, lift, s.ha, s.hb);
      if (!foot && !painted) joint(s.a[0], s.a[1], r.w / 2, col, s.ha === undefined ? undefined : s.ha + lift - .005);
      if (onSquare && !snow) {
        const [ox, oz] = houseSide(s.a, s.b), o = r.w / 2 - .3;
        ribbon([s.a[0] + ox * o, s.a[1] + oz * o], [s.b[0] + ox * o, s.b[1] + oz * o], .14, COL.yellow, lift + .03);
      }
      if (/primary|secondary|tertiary|trunk/.test(t) && !snow) {
        const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz);
        for (let d = 1; d + 3 < l; d += 8)
          ribbon([s.a[0] + dx * d / l, s.a[1] + dz * d / l], [s.a[0] + dx * (d + 3) / l, s.a[1] + dz * (d + 3) / l], .16, COL.line, lift + .025, s.ha, s.hb);
      }
      if (r.bridge) {
        const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz);
        for (const side of [-1, 1]) {
          const ox = -dz / l * (r.w / 2 + .2) * side, oz = dx / l * (r.w / 2 + .2) * side;
          for (let k = 0; k < 2; k++) {
            const u = (k + .5) / 2, y = s.ha + (s.hb - s.ha) * u;
            geo.box(s.a[0] + dx * u + ox, y - .5, s.a[1] + dz * u + oz, .25, 1.4, l / 2 + .1, C('#a7a29a'), yaw);
          }
        }
      }
    }
    for (const rail of data.rails) for (let i = 1; i < rail.p.length; i++) {
      const a = rail.p[i - 1], b = rail.p[i];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const [ci, cj] = chunkOf(mx, mz);
      if (data !== this.town.chunks.get(ck(ci, cj))) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      ribbon(a, b, 3, C('#6f675c'), .1);
      for (const side of [-.72, .72]) {
        const ox = -dz / l * side, oz = dx / l * side;
        ribbon([a[0] + ox, a[1] + oz], [b[0] + ox, b[1] + oz], .12, C('#3a3532'), .22);
      }
    }
  }

  water(data, water, pool, x0, z0) {
    const white = C('#ffffff');
    for (const r of data.rivers) for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1], b = r.p[i];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (mx < x0 || mx >= x0 + CHUNK || mz < z0 || mz >= z0 + CHUNK) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, w = r.w / 2 + 1;
      const nx = -dz / l * w, nz = dx / l * w, ex = dx / l * 1.5, ez = dz / l * 1.5;
      water.flat([a[0] - ex + nx, r.y[i - 1], a[1] - ez + nz], [b[0] + ex + nx, r.y[i], b[1] + ez + nz], [b[0] + ex - nx, r.y[i] - .002, b[1] + ez - nz], [a[0] - ex - nx, r.y[i - 1] - .002, a[1] - ez - nz], white);
    }
    for (const w of data.waters) {
      const [cx, cz] = centroid(w.p);
      if (cx < x0 || cx >= x0 + CHUNK || cz < z0 || cz >= z0 + CHUNK) continue;
      (w.pool ? pool : water).cap(w.p, w.level, white);
    }
  }

  furniture(data, solid, lamps, x0, z0) {
    const T = this.town.terrain;
    let acc = 0;
    for (const s of data.roads) {
      if (!/^(primary|secondary|tertiary|residential|living_street|pedestrian)$/.test(s.r.type) || Math.hypot(s.a[0], s.a[1]) > 1500) continue;
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz);
      acc += l;
      if (acc < 34 || l < .1) continue;
      acc = 0;
      const x = s.a[0] - dz / l * (s.r.w / 2 + 1.6), z = s.a[1] + dx / l * (s.r.w / 2 + 1.6), y = T.surface(x, z);
      if (Math.hypot(x, z) < 260) {           // the old centre has black lamps with two globes
        solid.box(x, y, z, .13, 3.7, .13, C('#17181a'));
        solid.box(x, y + 3.55, z, 1, .08, .08, C('#17181a'));
        for (const o of [-.5, .5]) lamps.box(x + o, y + 3.6, z, .34, .38, .34, C('#ffffff'));
      } else {
        solid.box(x, y, z, .14, 5.6, .14, C('#3d4247'));
        lamps.box(x, y + 5.6, z, .42, .28, .42, C('#ffffff'));
      }
    }
    for (const a of data.areas) {
      if (a.kind !== 'paved' || Math.hypot(...a.p[0]) > 400) continue;
      a.p.forEach((p, i) => {
        const q = a.p[(i + 1) % a.p.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (let d = 2; d < l - 1; d += 3.5) {
          const x = p[0] + (q[0] - p[0]) * d / l, z = p[1] + (q[1] - p[1]) * d / l;
          if (x < x0 || x >= x0 + CHUNK || z < z0 || z >= z0 + CHUNK) continue;
          solid.pyramid(x, T.surface(x, z), z, .34, .55, 8, C('#e6e3da'));
        }
      });
    }
    const mine = (x, z) => x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK;
    for (const s of data.roads) {      // white stone bollards along the house side of the square
      if (!squareRoad(s)) continue;
      const [ox, oz] = houseSide(s.a, s.b), l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      for (let d = 1.6; d < l; d += 3.2) {
        const x = s.a[0] + (s.b[0] - s.a[0]) * d / l + ox * (s.r.w / 2 + .35), z = s.a[1] + (s.b[1] - s.a[1]) * d / l + oz * (s.r.w / 2 + .35);
        if (this.town.nearestRoad(x, z, true, 3) || this.town.collide(x, z, .4)[2]) continue;
        const y = T.surface(x, z);
        solid.box(x, y, z, .46, .3, .46, C('#dcd8ce'), 0);
        solid.pyramid(x, y + .3, z, .32, .34, 8, C('#e9e6dd'));
      }
    }
    for (const [x, z] of squareLamps()) {      // the square's black candelabra lamps
      if (!mine(x, z) || data.areas.some(a => a.kind === 'parking' && inPoly(x, z, a.p))) continue;
      const y = T.surface(x, z), iron = C('#141517');
      solid.pyramid(x, y, z, .3, .9, 6, iron);
      solid.box(x, y, z, .14, 4.5, .14, iron);
      solid.box(x, y + 3.75, z, 1.3, .07, .07, iron); solid.box(x, y + 3.75, z, .07, .07, 1.3, iron);
      for (const [dx, dz, h] of [[-.65, 0, 3.82], [.65, 0, 3.82], [0, -.65, 3.82], [0, .65, 3.82], [0, 0, 4.5]]) {
        lamps.box(x + dx, y + h, z + dz, .28, .36, .28, C('#ffffff'));
        solid.pyramid(x + dx, y + h + .36, z + dz, .25, .2, 4, iron);
      }
    }
    for (const p of data.pois) {
      const t = p.t, x = p.x, z = p.z;
      if (p.building) continue;
      const y = T.surface(x, z);
      if (t.historic === 'memorial' || t.historic === 'monument' || t.tourism === 'artwork') {
        solid.box(x, y, z, 1.7, .5, 1.7, C('#8e897f')); solid.box(x, y + .5, z, 1, 1.6, 1, C('#b8b1a3'));
        const bronze = C('#4c5a4a');
        solid.box(x, y + 2.1, z, .55, 1.1, .35, bronze); solid.box(x, y + 3.2, z, .34, .36, .34, bronze);
      } else if (t.amenity === 'fountain' && inSquare(x, z)) {
        const stone = C('#9b978d'), dark = C('#77736a');
        for (const [dx, dz, w, d] of [[0, -1.65, 3.6, .35], [0, 1.65, 3.6, .35], [-1.65, 0, .35, 2.95], [1.65, 0, .35, 2.95]]) solid.box(x + dx, y, z + dz, w, .5, d, stone);
        solid.box(x, y, z, 2.95, .3, 2.95, C('#4f6c74'));
        solid.box(x, y, z, 1.1, .75, 1.1, dark); solid.box(x, y + .75, z, .7, .5, .7, stone); solid.box(x, y + 1.25, z, .95, .14, .95, dark);
        solid.box(x, y + 1.39, z, .34, .28, .34, stone);
        solid.ball(x, y + 2.0, z, .42, dark);
      } else if (t.highway === 'bus_stop') {
        solid.box(x - 1.3, y, z, .1, 2.4, .1, C('#40464d')); solid.box(x + 1.3, y, z, .1, 2.4, .1, C('#40464d'));
        solid.box(x, y + 2.4, z, 3, .14, 1.4, C('#2f5d8a')); solid.box(x, y + .5, z - .5, 2.2, .1, .4, C('#8a5a33'));
      } else if (t.amenity === 'bench') {
        solid.box(x, y + .4, z, 1.6, .08, .45, C('#8a5a33')); solid.box(x, y + .5, z - .24, 1.6, .5, .07, C('#8a5a33'));
      } else if (t.amenity === 'waste_basket') solid.box(x, y, z, .4, .8, .4, C('#39423b'));
    }
  }

  vegetation(data, group, x0, z0) {
    const lists = [[], [], []];
    const r = rnd((x0 * 31 + z0 * 17) | 0);
    for (const [x, z, k] of data.trees) lists[k].push([x, z, .8 + r() * .5]);
    for (const a of data.areas) {
      const per = a.kind === 'forest' ? 75 : a.kind === 'park' || a.kind === 'cemetery' ? 260 : a.kind === 'scrub' ? 120 : 0;
      if (!per) continue;
      const n = Math.min(380, CHUNK * CHUNK / per);
      for (let i = 0; i < n; i++) {
        const x = x0 + r() * CHUNK, z = z0 + r() * CHUNK;
        if (inPoly(x, z, a.p) && !this.town.nearestRoad(x, z, false, 4)) lists[r() < (a.kind === 'cemetery' ? .5 : .12) ? 1 : 0].push([x, z, (a.kind === 'scrub' ? .4 : .8) + r() * .5]);
      }
    }
    const mine = (x, z) => x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK;
    const stones = data.pois.filter(p => p.t.historic || p.t.amenity === 'fountain');
    for (const a of data.areas) {      // rows of pollarded trees on the square's lawns
      if ((a.kind !== 'grass' && a.kind !== 'village_green') || !inSquare(...centroid(a.p))) continue;
      for (const [x, z] of rowAlong(a.p, 5.5)) if (mine(x, z) && !stones.some(p => Math.hypot(p.x - x, p.z - z) < 3)) lists[2].push([x, z, 1.1 + r() * .16]);
    }
    for (const [x, z] of SPRUCES) if (mine(x, z)) lists[1].push([x, z, 2]);
    for (const [x, z] of BROADLEAVES) if (mine(x, z)) lists[0].push([x, z, 1.8]);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    lists.forEach((list, k) => {
      if (!list.length) return;
      const geo = this.treeGeo[k === 2 ? 'pollard' : k ? 'fir' : WINTER ? 'bare' : 'leaf'];
      const im = new THREE.InstancedMesh(geo, this.mats.solid, list.length);
      list.forEach(([x, z, s], i) => {
        q.setFromAxisAngle(up, i * 2.4);
        m.compose(new THREE.Vector3(x, this.town.terrain.surface(x, z) - .1, z), q, new THREE.Vector3(s, s, s));
        im.setMatrixAt(i, m);
      });
      im.computeBoundingSphere();
      group.add(im);
    });
  }

  // shop and building names on the facades
  signs(data) {
    const items = [];
    for (const p of data.pois) {
      const name = p.t.name;
      if (!name || !(p.t.shop || p.t.amenity || p.t.office || p.t.tourism)) continue;
      if (p.t.amenity === 'place_of_worship' || p.t.amenity === 'parking') continue;
      let best = null, bd = 14;
      const near = p.building ? [p.building] : data.buildings.filter(b => p.x > b.box[0] - 14 && p.x < b.box[2] + 14 && p.z > b.box[1] - 14 && p.z < b.box[3] + 14);
      const road = p.building ? this.town.nearestRoad(p.x, p.z, false, 60) : null;
      const from = road ? [road.x, road.z] : [p.x, p.z];
      if (p.building) bd = 1e9;
      for (const b of near) for (let i = 0; i < b.p.length; i++) {
        const a = b.p[i], c = b.p[(i + 1) % b.p.length];
        if (Math.hypot(c[0] - a[0], c[1] - a[1]) < 3.4) continue;
        const [d, x, z] = segDist(from[0], from[1], a, c);
        if (d < bd) { bd = d; best = { x, z, a, c, b }; }
      }
      if (best && !this.photoWay.has(best.b.id) && !churchOf(best.b)) items.push({ name, ...best });   // photos already show their signs
      if (items.length >= 20) break;
    }
    if (!items.length) return null;
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512;
    const g = cv.getContext('2d');
    const geo = new Geo(true), white = C('#ffffff');
    const BG = ['#1f3a5f', '#7a1f1f', '#1e5b3a', '#33302d', '#8a5a12'];
    items.forEach((s, i) => {
      const sx = (i % 2) * 256, sy = Math.floor(i / 2) * 48;
      g.fillStyle = BG[s.name.length % BG.length]; g.fillRect(sx + 2, sy + 2, 252, 44);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = 28;
      do g.font = `bold ${size}px -apple-system, Arial, sans-serif`; while (g.measureText(s.name).width > 240 && --size > 13);
      g.fillText(s.name, sx + 128, sy + 25, 244);
      const l = Math.hypot(s.c[0] - s.a[0], s.c[1] - s.a[1]), tx = (s.c[0] - s.a[0]) / l, tz = (s.c[1] - s.a[1]) / l;
      const half = Math.min(2.4, l / 2 - .2);
      const along = Math.max(half, Math.min(l - half, (s.x - s.a[0]) * tx + (s.z - s.a[1]) * tz));
      const x = s.a[0] + tx * along - tz * .2, z = s.a[1] + tz * along + tx * .2;
      const y = this.town.terrain.surface(x, z) + 2.75, h = half * .38;
      const u0 = sx / 512, u1 = (sx + 256) / 512, v1 = 1 - sy / 512, v0 = 1 - (sy + 48) / 512;
      geo.quad([x - tx * half, y, z - tz * half], [x + tx * half, y, z + tz * half], [x + tx * half, y + h, z + tz * half], [x - tx * half, y + h, z - tz * half], white, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
    });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mesh = geo.mesh(new THREE.MeshBasicMaterial({ map: tex, color: 0xdddddd }));
    mesh.userData.own = true;
    return mesh;
  }
}

function samplePhoto(img, b, x0, z0) {
  const k = img.width / CHUNK;
  let r = 0, g = 0, bl = 0, n = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const px = Math.round((b.x + i * 1.2 - x0) * k), py = Math.round((b.z + j * 1.2 - z0) * k);
    if (px < 0 || py < 0 || px >= img.width || py >= img.height) continue;
    const o = (py * img.width + px) * 4;
    r += img.data[o]; g += img.data[o + 1]; bl += img.data[o + 2]; n++;
  }
  if (n < 6) return null;
  return new THREE.Color().setRGB(r / n / 255, g / n / 255, bl / n / 255, THREE.SRGBColorSpace);
}

function makeTreeGeos() {
  const trunk = C('#5b4634');
  const bare = new Geo();
  const limb = (ax, ay, az, bx, by, bz, w, col, g = bare) => {
    for (const [ox, oz, px, pz] of [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]])
      g.quad([ax + ox * w, ay, az + oz * w], [ax + px * w, ay, az + pz * w], [bx + px * w * .3, by, bz + pz * w * .3], [bx + ox * w * .3, by, bz + oz * w * .3], col);
  };
  limb(0, 0, 0, 0, 4.6, 0, .24, trunk);
  const r = rnd(7);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, y = 2.2 + i * .34, len = 1.2 + r() * 1.3, ex = Math.cos(a) * len, ez = Math.sin(a) * len, ey = y + 1 + r() * 1.2;
    limb(0, y, 0, ex, ey, ez, .11, trunk);
    limb(ex * .5, (y + ey) / 2, ez * .5, ex * .5 + Math.cos(a + 1.3) * .8, ey + .5, ez * .5 + Math.sin(a + 1.3) * .8, .05, trunk);
  }
  const leaf = new Geo();
  leaf.box(0, 0, 0, .35, 2.6, .35, trunk);
  const crown = new THREE.IcosahedronGeometry(1, 0).attributes.position;
  const blob = (x, y, z, s, col, g = leaf, flat = 1) => {
    for (let i = 0; i < crown.count; i += 3) {
      const P = k => [x + crown.getX(i + k) * s, y + crown.getY(i + k) * s * flat, z + crown.getZ(i + k) * s];
      g.tri(P(0), P(1), P(2), col);
    }
  };
  // clipped, umbrella-shaped trees as on the square
  const pollard = new Geo();
  pollard.box(0, 0, 0, .28, 2.2, .28, trunk);
  if (WINTER) {
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, rad = .5 + r() * 1, ex = Math.cos(a) * rad, ez = Math.sin(a) * rad, ey = 2.8 + r() * .7;
      limb(0, 2.1, 0, ex, ey, ez, .055, trunk, pollard);
      for (let j = 0; j < 11; j++) {   // twigs end on a flattened dome
        const b = a + (r() - .5) * 2.4, up = r(), out = 2.3 * Math.sqrt(1 - up * up * .85);
        limb(ex, ey, ez, Math.cos(b) * out, 2.7 + up * 1.6, Math.sin(b) * out, .022, j % 3 ? trunk : C('#6e5a48'), pollard);
      }
    }
  } else {
    blob(0, 3.4, 0, 2.6, C('#4f8230'), pollard, .6);
    blob(1, 3.1, .6, 1.7, C('#5d9238'), pollard, .6); blob(-1.1, 3.2, -.5, 1.6, C('#447229'), pollard, .6);
  }
  blob(0, 4, 0, 2.1, C('#4c7a32')); blob(.9, 3.4, .5, 1.4, C('#5a8a38')); blob(-.8, 4.6, -.4, 1.3, C('#3f6b2b'));
  const fir = new Geo();
  fir.box(0, 0, 0, .3, 1.4, .3, trunk);
  for (let i = 0; i < 4; i++) fir.pyramid(0, 1 + i * 1.05, 0, 1.9 - i * .36, 1.9, 7, C('#2c5233'), i);
  const geo = g => g.mesh(undefined).geometry;
  return { bare: geo(bare), leaf: geo(leaf), fir: geo(fir), pollard: geo(pollard) };
}
