// Round minimap and the full map with places to jump to.
import { BOUNDS } from './data.js';
import { centroid, segDist } from './features.js';

const $ = id => document.getElementById(id);
const K = .25;  // map pixels per metre

export class MapView {
  constructor(town, actors, ui) {
    this.town = town; this.actors = actors; this.ui = ui;
    this.base = this.draw();
    this.mini = $('mini');
    this.places = this.findPlaces();
    $('mini').addEventListener('pointerdown', e => { e.preventDefault(); this.open(); });
    $('closeMap').addEventListener('click', () => this.close());
    this.view = { x: 0, z: 0, s: 1.6 };
    const cv = $('bigmap'), pts = new Map();
    let moved = 0, pinch = 0;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; });
    cv.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      moved += Math.abs(dx) + Math.abs(dy);
      p[0] = e.clientX; p[1] = e.clientY;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) this.view.s = Math.max(.25, Math.min(6, this.view.s * d / pinch));
        pinch = d;
      } else { this.view.x -= dx / (K * this.view.s); this.view.z -= dy / (K * this.view.s); }
      this.drawBig();
    });
    const up = e => {
      const had = pts.delete(e.pointerId); pinch = 0;
      if (had && moved < 8 && pts.size === 0 && e.type === 'pointerup') {
        const r = cv.getBoundingClientRect();
        const x = this.view.x + (e.clientX - r.left - r.width / 2) / (K * this.view.s);
        const z = this.view.z + (e.clientY - r.top - r.height / 2) / (K * this.view.s);
        this.go(x, z);
      }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); this.view.s = Math.max(.25, Math.min(6, this.view.s * (e.deltaY < 0 ? 1.15 : .87))); this.drawBig(); }, { passive: false });
    $('callCar').addEventListener('click', () => { this.close(); actors.callCar(); });
  }

  draw() {
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((BOUNDS.maxX - BOUNDS.minX) * K); cv.height = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) * K);
    const g = cv.getContext('2d');
    const X = x => (x - BOUNDS.minX) * K, Z = z => (z - BOUNDS.minZ) * K;
    g.fillStyle = '#2b3328'; g.fillRect(0, 0, cv.width, cv.height);
    const poly = p => { g.beginPath(); p.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); g.closePath(); g.fill(); };
    const fill = { forest: '#24421f', park: '#3d5a2e', residential: '#383b39', industrial: '#413e3b', parking: '#4a4d55' };
    for (const a of this.town.areas) if (fill[a.kind]) { g.fillStyle = fill[a.kind]; poly(a.p); }
    g.fillStyle = '#3b7187';
    for (const w of this.town.waters) poly(w.p);
    g.lineCap = g.lineJoin = 'round';
    const line = (p, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); p.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); g.stroke(); };
    for (const r of this.town.rivers) line(r.p, Math.max(1.5, r.w * K), '#3b7187');
    for (const r of this.town.roads) line(r.p, Math.max(.6, r.w * K * .8), /primary|secondary|trunk/.test(r.type) ? '#e8c46a' : /foot|path|steps|cycle|track/.test(r.type) ? '#777f70' : '#c9ccd1');
    g.fillStyle = '#8b8177';
    for (const b of this.town.buildings) poly(b.p);
    return cv;
  }

  findPlaces() {
    const out = [{ name: 'Hlavné námestie', x: 0, z: 0 }];
    const want = [
      [p => /kurinec|zelen[aá] voda/i.test(p.t.name || ''), 'Kurinec – Zelená voda'],
      [p => p.t.amenity === 'townhall', 'Mestský úrad'],
      [p => p.t.tourism === 'museum'],
      [p => /župn/i.test(p.t.name || ''), 'Župný dom'],
      [p => p.t.amenity === 'place_of_worship' && p.t.name],
      [p => p.t.railway === 'station', 'Železničná stanica'],
      [p => p.t.amenity === 'bus_station', 'Autobusová stanica'],
      [p => p.t.amenity === 'hospital', 'Nemocnica'],
      [p => p.t.amenity === 'theatre' || p.t.amenity === 'arts_centre' || p.t.amenity === 'cinema'],
      [p => p.t.leisure === 'stadium' && p.t.name],
      [p => p.t.amenity === 'school' && p.t.name],
      [p => (p.t.historic || p.t.tourism === 'attraction') && p.t.name],
      [p => p.t.shop === 'supermarket' && p.t.name]
    ];
    const seen = new Set();
    for (const [test, label] of want) {
      for (const p of this.town.pois.filter(test)) {
        const name = label || p.t.name;
        if (seen.has(name) || out.length >= 40) continue;
        seen.add(name); out.push({ name, x: p.x, z: p.z });
      }
    }
    if (!seen.has('Kurinec – Zelená voda')) {
      const lake = this.town.waters.filter(w => !w.pool).map(w => centroid(w.p)).filter(c => c[1] > 2200)[0];
      if (lake) out.splice(1, 0, { name: 'Kurinec – Zelená voda', x: lake[0], z: lake[1] });
    }
    return out;
  }

  go(x, z) { this.close(); this.actors.teleport(x, z); }

  open() {
    this.view.x = this.actors.p.x; this.view.z = this.actors.p.z;
    $('mapwrap').classList.add('open');
    const list = $('places');
    list.textContent = '';
    for (const p of this.places) {
      const b = document.createElement('button');
      b.textContent = p.name;
      b.addEventListener('click', () => this.go(p.x, p.z));
      list.appendChild(b);
    }
    this.drawBig();
    this.isOpen = true;
  }
  close() { $('mapwrap').classList.remove('open'); this.isOpen = false; }

  drawBig() {
    const cv = $('bigmap'), r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const g = cv.getContext('2d'), s = this.view.s;
    g.scale(dpr, dpr);
    g.fillStyle = '#20261e'; g.fillRect(0, 0, r.width, r.height);
    g.translate(r.width / 2, r.height / 2); g.scale(s, s);
    g.translate(-(this.view.x - BOUNDS.minX) * K, -(this.view.z - BOUNDS.minZ) * K);
    g.drawImage(this.base, 0, 0);
    g.font = `${11 / s}px -apple-system, Arial`; g.textAlign = 'center';
    for (const p of this.places) {
      const x = (p.x - BOUNDS.minX) * K, z = (p.z - BOUNDS.minZ) * K;
      g.fillStyle = '#ffd45a'; g.beginPath(); g.arc(x, z, 3 / s, 0, 7); g.fill();
      if (s > 1.3) { g.strokeStyle = '#000a'; g.lineWidth = 3 / s; g.strokeText(p.name, x, z - 6 / s); g.fillStyle = '#fff'; g.fillText(p.name, x, z - 6 / s); }
    }
    this.arrow(g, (this.actors.p.x - BOUNDS.minX) * K, (this.actors.p.z - BOUNDS.minZ) * K, this.actors.p.yaw, 9 / s);
  }

  arrow(g, x, y, yaw, size) {
    const a = this.actors.ride ? this.actors.ride.yaw : yaw;
    g.save(); g.translate(x, y); g.rotate(Math.PI - a);
    g.fillStyle = '#ff4b3e'; g.strokeStyle = '#fff'; g.lineWidth = size * .18;
    g.beginPath(); g.moveTo(0, -size); g.lineTo(size * .7, size * .7); g.lineTo(0, size * .3); g.lineTo(-size * .7, size * .7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  update(camYaw) {
    const g = this.mini.getContext('2d'), S = this.mini.width, p = this.actors.p;
    g.clearRect(0, 0, S, S);
    g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 7); g.clip();
    g.fillStyle = '#20261e'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2); g.rotate(camYaw - Math.PI);
    const z = 3.2;
    g.scale(z, z);
    g.drawImage(this.base, -(p.x - BOUNDS.minX) * K, -(p.z - BOUNDS.minZ) * K);
    g.restore();
    g.save(); g.translate(S / 2, S / 2); g.rotate(camYaw - Math.PI);
    this.arrow(g, 0, 0, p.yaw, S * .09);
    g.restore();
  }

  // "you are here": street name and the landmark next to you
  where() {
    const p = this.actors.p;
    const road = this.town.nearestRoad(p.x, p.z, false, 30);
    let street = road && road.seg.r.name;
    if (!street) {
      let bd = 45;
      const [ci, cj] = [Math.floor(p.x / 200), Math.floor(p.z / 200)];
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++)
        for (const s of this.town.chunks.get(i + ',' + j)?.roads || []) if (s.r.name) { const d = segDist(p.x, p.z, s.a, s.b)[0]; if (d < bd) { bd = d; street = s.r.name; } }
    }
    let near = null, nd = 35;
    for (const q of this.town.pois) {
      if (!q.t.name) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < nd) { nd = d; near = q.t.name; }
    }
    return [street || 'Rimavská Sobota', near];
  }
}
