// Turns raw OpenStreetMap elements into buildings, roads, water, areas and places,
// plus the spatial index used for collisions.
import { toXZ, BOUNDS } from './data.js';

export const CHUNK = 200;
export const ck = (i, j) => i + ',' + j;
export const chunkOf = (x, z) => [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];

const ROAD_W = {
  motorway: 11, trunk: 10, primary: 9, secondary: 8, tertiary: 7, unclassified: 6, residential: 6,
  living_street: 5.5, service: 4, pedestrian: 6, track: 3, footway: 2, path: 1.6, cycleway: 2.6, steps: 2,
  primary_link: 6, secondary_link: 6, tertiary_link: 5, trunk_link: 6
};
export const isDrivable = t => !['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'track'].includes(t);

export function area(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return a / 2;
}
export function centroid(p) {
  let x = 0, z = 0;
  for (const q of p) { x += q[0]; z += q[1]; }
  return [x / p.length, z / p.length];
}
export function inPoly(x, z, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
export function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  let t = l ? ((x - a[0]) * dx + (z - a[1]) * dz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = a[0] + dx * t, pz = a[1] + dz * t;
  return [Math.hypot(x - px, z - pz), px, pz, t];
}
const bbox = p => {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of p) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
};

// join the outer ways of a multipolygon relation into closed rings
function rings(members) {
  const open = members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry)
    .map(m => m.geometry.filter(Boolean).map(g => toXZ(g.lat, g.lon)));
  const out = [], same = (a, b) => Math.abs(a[0] - b[0]) < .05 && Math.abs(a[1] - b[1]) < .05;
  while (open.length) {
    let r = open.pop().slice(), grew = true;
    while (grew && !same(r[0], r[r.length - 1])) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const s = open[i], end = r[r.length - 1];
        if (same(end, s[0])) r = r.concat(s.slice(1));
        else if (same(end, s[s.length - 1])) r = r.concat(s.slice(0, -1).reverse());
        else continue;
        open.splice(i, 1); grew = true; break;
      }
    }
    if (r.length > 3) out.push(r);
  }
  return out;
}

export class Town {
  constructor(osm, terrain) {
    this.terrain = terrain;
    this.buildings = []; this.roads = []; this.rivers = []; this.waters = []; this.areas = [];
    this.pois = []; this.trees = []; this.rails = []; this.bridges = []; this.slides = [];
    this.chunks = new Map();
    this.walls = new Map();   // collision segments, 20 m hash
    this.parse(osm);
    this.carveWater();
    this.makeBridges();
    this.index();
  }

  chunk(i, j) {
    const k = ck(i, j);
    let c = this.chunks.get(k);
    if (!c) this.chunks.set(k, c = { buildings: [], roads: [], rivers: [], waters: [], areas: [], pois: [], trees: [], rails: [] });
    return c;
  }

  parse(osm) {
    for (const e of osm.elements) {
      const t = e.tags || {};
      if (e.type === 'node') {
        const [x, z] = toXZ(e.lat, e.lon);
        if (t.natural === 'tree') this.trees.push([x, z, t.leaf_type === 'needleleaved' ? 1 : 0]);
        else if (Object.keys(t).length) this.pois.push({ x, z, t });
        continue;
      }
      let polys = [], line = null;
      if (e.type === 'way' && e.geometry) line = e.geometry.filter(Boolean).map(g => toXZ(g.lat, g.lon));
      else if (e.type === 'relation' && e.members) polys = rings(e.members);
      const closed = line && line.length > 3 && Math.abs(line[0][0] - line[line.length - 1][0]) < .05 && Math.abs(line[0][1] - line[line.length - 1][1]) < .05;
      if (closed) polys = [line];
      polys = polys.map(p => {
        p = p.slice(0, -1);
        if (area(p) < 0) p.reverse();
        return p;
      }).filter(p => p.length >= 3);

      if (t.attraction === 'water_slide' && line) { this.slides.push({ p: line }); continue; }
      if (t.building) { for (const p of polys) this.addBuilding(p, t, e.id); continue; }
      if (t.highway) {
        if (!line || line.length < 2) continue;
        if (t.area === 'yes' && closed) { this.areas.push({ p: polys[0], kind: 'paved', t }); continue; }
        const lanes = parseFloat(t.lanes);
        const w = parseFloat(t.width) || (lanes ? lanes * 3.1 : ROAD_W[t.highway]);
        if (w) this.roads.push({ p: line, w, type: t.highway, t, name: t.name || '', bridge: !!t.bridge && t.bridge !== 'no' });
        continue;
      }
      if (t.railway === 'rail' && line) { this.rails.push({ p: line }); continue; }
      if (t.waterway && line && ['river', 'stream', 'canal'].includes(t.waterway)) {
        this.rivers.push({ p: line, w: parseFloat(t.width) || (t.waterway === 'river' ? 18 : 4), name: t.name || '' });
        continue;
      }
      // river surfaces slope, so the Rimava is drawn from its centre line, not from a flat polygon
      if (t.water === 'river' || t.waterway === 'riverbank') continue;
      if (t.natural === 'water' || t.leisure === 'swimming_pool' || t.amenity === 'fountain') {
        for (const p of polys) this.waters.push({ p, pool: t.leisure === 'swimming_pool' || t.amenity === 'fountain', name: t.name || '' });
        if (t.name) this.addAreaPoi(polys, t);
        continue;
      }
      if (t.natural === 'tree_row' && line) {
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [line[i - 1], line[i]], n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8);
          for (let k = 0; k <= n; k++) this.trees.push([a[0] + (b[0] - a[0]) * k / (n || 1), a[1] + (b[1] - a[1]) * k / (n || 1), 0]);
        }
        continue;
      }
      const kind = t.landuse === 'forest' || t.natural === 'wood' ? 'forest'
        : t.natural === 'scrub' ? 'scrub'
        : t.leisure === 'park' || t.leisure === 'garden' ? 'park'
        : t.amenity === 'parking' ? 'parking'
        : t.leisure === 'pitch' || t.leisure === 'track' ? 'pitch'
        : t.landuse || t.leisure || null;
      if (kind) for (const p of polys) this.areas.push({ p, kind, t });
      if (t.name || t.amenity || t.tourism || t.historic) this.addAreaPoi(polys, t);
    }
  }

  addAreaPoi(polys, t) {
    if (!polys.length) return;
    const [x, z] = centroid(polys[0]);
    this.pois.push({ x, z, t, fromArea: true });
  }

  addBuilding(p, t, id) {
    const [x, z] = centroid(p);
    const b = { p, t, id, x, z, a: Math.abs(area(p)), box: bbox(p) };
    this.buildings.push(b);
    if (t.name || t.amenity || t.shop || t.tourism || t.historic || t.office) this.pois.push({ x, z, t, building: b, fromArea: true });
  }

  carveWater() {
    const T = this.terrain;
    for (const w of this.waters) {
      const hs = w.p.map(([x, z]) => T.raw(x, z)).sort((a, b) => a - b);
      w.level = hs[Math.floor(hs.length * .2)] - (w.pool ? -.15 : .25);
      if (w.pool) continue;
      const [x0, z0, x1, z1] = bbox(w.p);
      T.carve(x0, z0, x1, z1, (x, z) => inPoly(x, z, w.p) ? w.level - 1.6 : null);
    }
    for (const r of this.rivers) {
      // bed heights along the river, never rising in the direction of flow
      r.y = r.p.map(([x, z]) => T.raw(x, z) - 1.1);
      for (let i = 1; i < r.y.length; i++) r.y[i] = Math.min(r.y[i], r.y[i - 1] + .02);
    }
    for (const r of this.rivers) {
      const half = r.w / 2 + 3;
      for (let i = 1; i < r.p.length; i++) {
        const a = r.p[i - 1], b = r.p[i];
        const [x0, z0, x1, z1] = bbox([a, b]);
        T.carve(x0 - half, z0 - half, x1 + half, z1 + half, (x, z) => {
          const [d, , , u] = segDist(x, z, a, b);
          return d < half ? r.y[i - 1] + (r.y[i] - r.y[i - 1]) * u - .9 : null;
        });
      }
    }
  }

  makeBridges() {
    const T = this.terrain;
    for (const r of this.roads) {
      if (!r.bridge) continue;
      const a = r.p[0], b = r.p[r.p.length - 1];
      const ha = T.raw(a[0], a[1]), hb = T.raw(b[0], b[1]);
      let len = 0; const acc = [0];
      for (let i = 1; i < r.p.length; i++) acc.push(len += Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]));
      r.deck = acc.map(s => ha + (hb - ha) * (len ? s / len : 0) + .25);
      this.bridges.push(r);
    }
  }

  // height that feet and wheels stand on
  ground(x, z) {
    let h = this.terrain.surface(x, z);
    for (const r of this.bridges) {
      for (let i = 1; i < r.p.length; i++) {
        const [d, , , u] = segDist(x, z, r.p[i - 1], r.p[i]);
        if (d < r.w / 2 + 1) return Math.max(h, r.deck[i - 1] + (r.deck[i] - r.deck[i - 1]) * u);
      }
    }
    return h;
  }

  inWater(x, z) {
    const c = this.chunks.get(ck(...chunkOf(x, z)));
    if (!c) return false;
    let wet = false;
    for (const w of c.waters) if (!w.pool && inPoly(x, z, w.p)) wet = true;
    for (const r of c.rivers) {
      if (wet) break;
      for (let i = 1; i < r.p.length; i++) if (segDist(x, z, r.p[i - 1], r.p[i])[0] < r.w / 2 - .5) { wet = true; break; }
    }
    if (!wet) return false;
    for (const r of this.bridges)
      for (let i = 1; i < r.p.length; i++) if (segDist(x, z, r.p[i - 1], r.p[i])[0] < r.w / 2 + 1) return false;
    return true;
  }

  index() {
    const put = (name, obj, pts, pad) => {
      const [x0, z0, x1, z1] = bbox(pts);
      for (let i = Math.floor((x0 - pad) / CHUNK); i <= Math.floor((x1 + pad) / CHUNK); i++)
        for (let j = Math.floor((z0 - pad) / CHUNK); j <= Math.floor((z1 + pad) / CHUNK); j++) this.chunk(i, j)[name].push(obj);
    };
    const own = (name, obj, x, z) => this.chunk(...chunkOf(x, z))[name].push(obj);
    for (const b of this.buildings) {
      own('buildings', b, b.x, b.z);
      for (let i = 0; i < b.p.length; i++) this.addWall(b.p[i], b.p[(i + 1) % b.p.length]);
    }
    // roads are cut into pieces; each piece belongs to exactly one chunk
    for (const r of this.roads) for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1], b = r.p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40));
      for (let k = 0; k < n; k++) {
        const L = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        const s = L(k / n), e = L((k + 1) / n);
        const seg = { r, a: s, b: e };
        if (r.deck) { seg.ha = r.deck[i - 1] + (r.deck[i] - r.deck[i - 1]) * k / n; seg.hb = r.deck[i - 1] + (r.deck[i] - r.deck[i - 1]) * (k + 1) / n; }
        own('roads', seg, (s[0] + e[0]) / 2, (s[1] + e[1]) / 2);
      }
    }
    for (const r of this.rivers) put('rivers', r, r.p, r.w);
    for (const w of this.waters) put('waters', w, w.p, 0);
    for (const a of this.areas) put('areas', a, a.p, 0);
    for (const r of this.rails) put('rails', r, r.p, 3);
    for (const p of this.pois) own('pois', p, p.x, p.z);
    for (const t of this.trees) own('trees', t, t[0], t[1]);
  }

  addWall(a, b) {
    const seg = [a, b];
    for (let i = Math.floor(Math.min(a[0], b[0]) / 20); i <= Math.floor(Math.max(a[0], b[0]) / 20); i++)
      for (let j = Math.floor(Math.min(a[1], b[1]) / 20); j <= Math.floor(Math.max(a[1], b[1]) / 20); j++) {
        const k = i * 100000 + j;
        let l = this.walls.get(k);
        if (!l) this.walls.set(k, l = []);
        l.push(seg);
      }
  }

  wallsNear(x, z) {
    const out = [], ci = Math.floor(x / 20), cj = Math.floor(z / 20);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const l = this.walls.get(i * 100000 + j);
      if (l) out.push(...l);
    }
    return out;
  }

  // push a circle out of walls; returns [x, z, hit]
  collide(x, z, r) {
    let hit = false;
    for (let pass = 0; pass < 2; pass++)
      for (const [a, b] of this.wallsNear(x, z)) {
        const [d, px, pz] = segDist(x, z, a, b);
        if (d < r && d > 1e-4) { x = px + (x - px) / d * r; z = pz + (z - pz) / d * r; hit = true; }
      }
    x = Math.max(BOUNDS.minX + 5, Math.min(BOUNDS.maxX - 5, x));
    z = Math.max(BOUNDS.minZ + 5, Math.min(BOUNDS.maxZ - 5, z));
    return [x, z, hit];
  }

  nearestRoad(x, z, drivableOnly, max = 60) {
    let best = null, bd = max;
    const [ci, cj] = chunkOf(x, z);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const c = this.chunks.get(ck(i, j));
      if (!c) continue;
      for (const s of c.roads) {
        if (drivableOnly && !isDrivable(s.r.type)) continue;
        const [d, px, pz] = segDist(x, z, s.a, s.b);
        if (d < bd) { bd = d; best = { seg: s, x: px, z: pz, d }; }
      }
    }
    return best;
  }
}
