// The mayor, everything he can ride, traffic, passers-by and the follow camera.
import * as THREE from '../vendor/three.module.min.js';
import { person, car, bicycle, blob, CAR_TYPES, CAR_COLORS } from './models.js';
import { CHUNK, ck, chunkOf, isDrivable, centroid, inPoly } from './features.js';

const rnd = seed => { let s = Math.abs(seed) % 2147483646 + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; };
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export class Actors {
  constructor(scene, town, ui) {
    this.scene = scene; this.town = town; this.ui = ui;
    this.vehicles = []; this.spawned = new Set();
    this.traffic = []; this.walkers = [];
    this.mayor = person({ chain: true });
    this.mayorShadow = blob(1, 1);
    scene.add(this.mayor, this.mayorShadow);
    this.p = { x: 0, z: 0, y: 0, vy: 0, yaw: 0, phase: 0, speed: 0 };
    this.ride = null;
    this.cam = { yaw: 0, pitch: .2, idle: 9, pos: new THREE.Vector3(), first: true };
    this.indexRoadEnds();
  }

  indexRoadEnds() {
    this.ends = new Map();
    const key = p => Math.round(p[0]) + ':' + Math.round(p[1]);
    this.key = key;
    for (const r of this.town.roads) {
      if (!isDrivable(r.type) || r.type === 'service') continue;
      r.p.forEach((pt, i) => {
        const k = key(pt);
        if (!this.ends.has(k)) this.ends.set(k, []);
        this.ends.get(k).push([r, i]);
      });
    }
  }

  spawn() {
    const church = this.town.buildings.filter(b => Math.hypot(b.x, b.z) < 180 && (b.t.amenity === 'place_of_worship' || b.t.building === 'church'))
      .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
    const target = church ? [church.x, church.z] : [0, -30];
    // stand back far enough to see the whole church, preferring the side with a clear view
    let spot = [0, 0], best = -1e9;
    for (const r of [55, 48, 64, 42, 34, 75]) for (let a = 0; a < 6.28; a += .25) {
      const x = target[0] + Math.cos(a) * r, z = target[1] + Math.sin(a) * r;
      if (!this.free(x, z, 3.5)) continue;
      let clear = 0;
      for (let u = .1; u < .7; u += .1) if (this.free(x + (target[0] - x) * u, z + (target[1] - z) * u, 1)) clear++;
      const score = clear * 10 - Math.abs(r - 55) * .5 - Math.hypot(x, z) * .1;
      if (score > best) { best = score; spot = [x, z]; }
    }
    this.p.x = spot[0]; this.p.z = spot[1];
    this.p.yaw = this.cam.yaw = Math.atan2(target[0] - spot[0], target[1] - spot[1]);
    // one car and one bicycle waiting next to the mayor
    const f = [Math.sin(this.p.yaw), Math.cos(this.p.yaw)], right = [-f[1], f[0]];
    const place = (kind, side, fwd) => {
      for (let k = 0; k < 14; k++) {
        const s = side + Math.sign(side) * k * .7;
        const x = spot[0] + right[0] * s + f[0] * fwd, z = spot[1] + right[1] * s + f[1] * fwd;
        if (this.free(x, z, 1.8)) return this.add(kind, x, z, this.p.yaw, kind === 'car' ? CAR_TYPES[1] : null, kind === 'car' ? 0x1c1e21 : 0x1f4a7c);
      }
    };
    place('car', 2.7, 1); place('bike', -2.2, 1.2);
  }

  free(x, z, r) {
    if (this.town.collide(x, z, r)[2] || this.town.inWater(x, z)) return false;
    const c = this.town.chunks.get(ck(...chunkOf(x, z)));
    return !(c && c.buildings.some(b => inPoly(x, z, b.p)));
  }

  add(kind, x, z, yaw, type, color, chunk = null) {
    const model = kind === 'car' ? car(type, color) : bicycle(color);
    const v = { kind, model, x, z, yaw, v: 0, steer: 0, chunk, len: kind === 'car' ? 4.2 : 1.6, pitch: 0 };
    this.scene.add(model); this.vehicles.push(v); this.seat(v);
    return v;
  }

  // parked cars and bikes appear in the streets around the player
  populate(x, z) {
    const [ci, cj] = chunkOf(x, z);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const k = ck(i, j);
      if (this.spawned.has(k)) continue;
      this.spawned.add(k);
      const c = this.town.chunks.get(k);
      if (!c) continue;
      const r = rnd(i * 7919 + j * 104729);
      let n = 0;
      for (const a of c.areas) {
        if (a.kind !== 'parking') continue;
        const [px, pz] = centroid(a.p);
        if (chunkOf(px, pz)[0] !== i || chunkOf(px, pz)[1] !== j) continue;
        for (let q = -2; q <= 2 && n < 5; q++) {
          const X = px + q * 2.7, Z = pz;
          if (inPoly(X, Z, a.p) && this.free(X, Z, 1.6) && r() < .7) { this.add('car', X, Z, 0, CAR_TYPES[r() * 4 | 0], CAR_COLORS[r() * 8 | 0], k); n++; }
        }
      }
      for (const s of c.roads) {
        if (n >= 5) break;
        if (!['residential', 'living_street', 'service'].includes(s.r.type) || r() > .09) continue;
        const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz);
        if (l < 8) continue;
        const off = s.r.w / 2 - .4, X = (s.a[0] + s.b[0]) / 2 - dz / l * off, Z = (s.a[1] + s.b[1]) / 2 + dx / l * off;
        if (!this.free(X, Z, 1.3)) continue;
        this.add('car', X, Z, Math.atan2(dx, dz), CAR_TYPES[r() * 4 | 0], CAR_COLORS[r() * 8 | 0], k); n++;
      }
      let bikes = 0;
      for (const p of c.pois) {
        if (bikes >= 1 || !(p.t.shop || p.t.amenity === 'school' || p.t.amenity === 'cafe' || p.t.amenity === 'bicycle_parking') || r() > .4) continue;
        const X = p.x + 1.5, Z = p.z + 1.5;
        if (this.free(X, Z, .8)) { this.add('bike', X, Z, r() * 6, null, [0xb8231f, 0x1f4a7c, 0x2f6b46, 0x222222][r() * 4 | 0], k); bikes++; }
      }
    }
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.chunk && Math.hypot(v.x - x, v.z - z) > CHUNK * 2.6) { this.remove(v.model); this.vehicles.splice(i, 1); this.spawned.delete(v.chunk); }
    }
  }
  remove(model) {
    this.scene.remove(model);
    model.traverse(o => { if (o.geometry && o.geometry.type !== 'ExtrudeGeometry' && o.geometry.type !== 'CylinderGeometry') o.geometry.dispose(); });
  }

  seat(v) {
    const f = [Math.sin(v.yaw), Math.cos(v.yaw)], h = v.len * .33;
    const a = this.town.ground(v.x + f[0] * h, v.z + f[1] * h), b = this.town.ground(v.x - f[0] * h, v.z - f[1] * h);
    v.y = (a + b) / 2 + .12;
    v.pitch = Math.atan2(b - a, h * 2);
    v.model.position.set(v.x, v.y, v.z);
    v.model.rotation.set(v.pitch, v.yaw, 0, 'YXZ');
  }

  /* ----- getting on and off ----- */
  nearest() {
    let best = null, bd = 1e9;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.p.x, v.z - this.p.z), reach = v.kind === 'car' ? 3.6 : 2.4;
      if (d < reach && d < bd) { bd = d; best = v; }
    }
    for (const t of this.traffic) {
      const d = Math.hypot(t.x - this.p.x, t.z - this.p.z);
      if (d < 4.4 && d < bd) { bd = d; best = t; }
    }
    return best;
  }

  actionLabel() {
    if (this.ride) return { icon: '🚶', text: 'Vystúpiť' };
    const v = this.nearest();
    if (!v) return null;
    return v.kind === 'bike' ? { icon: '🚲', text: 'Na bicykel' } : { icon: '🚗', text: 'Požičať auto' };
  }

  action() {
    if (this.ride) {
      const v = this.ride;
      if (Math.abs(v.v) > 4) return this.ui.toast('Najprv zabrzdi.');
      const left = [Math.cos(v.yaw), -Math.sin(v.yaw)];
      for (const s of [1.7, -1.7, 2.8]) {
        const x = v.x + left[0] * s, z = v.z + left[1] * s;
        if (this.free(x, z, .4) || s === 2.8) { [this.p.x, this.p.z] = this.town.collide(x, z, .4); break; }
      }
      v.v = 0; this.ride = null; this.p.yaw = v.yaw;
      return;
    }
    const v = this.nearest();
    if (!v) return;
    const i = this.traffic.indexOf(v);
    if (i >= 0) { this.traffic.splice(i, 1); this.vehicles.push(v); }
    v.chunk = null;               // once borrowed it stays where you leave it
    v.v = 0; this.ride = v; this.cam.idle = 9;
    if (v.kind === 'car') this.ui.toast(i >= 0 ? '„Úradná záležitosť!“ Primátor si požičal auto.' : 'Primátor si požičal auto na úradné účely.');
    else this.ui.toast('Primátor jazdí ekologicky.');
  }

  /* ----- per frame ----- */
  update(dt, input, camera) {
    if (input.action) this.action();
    if (this.ride) this.drive(dt, input); else this.walk(dt, input);
    this.updateTraffic(dt);
    this.updateWalkers(dt);
    this.follow(dt, input, camera);
  }

  walk(dt, input) {
    const p = this.p, m = Math.min(1, Math.hypot(input.jx, input.jy));
    let speed = 0;
    if (m > .08) {
      speed = m < .75 ? 1.2 + m * 2.2 : 3.2 + (m - .75) * 14;
      const c = this.cam.yaw, f = [Math.sin(c), Math.cos(c)], r = [-f[1], f[0]];
      let dx = -f[0] * input.jy + r[0] * input.jx, dz = -f[1] * input.jy + r[1] * input.jx;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      p.yaw += angle(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 12);
      const steps = Math.ceil(speed * dt / .25);
      for (let s = 0; s < steps; s++) {
        let [x, z] = this.town.collide(p.x + dx * speed * dt / steps, p.z + dz * speed * dt / steps, .38);
        for (const v of this.vehicles) {
          const d = Math.hypot(x - v.x, z - v.z), R = v.kind === 'car' ? 1.35 : .45;
          if (d < R && d > .01 && p.y - this.town.ground(x, z) < 1) { x = v.x + (x - v.x) / d * R; z = v.z + (z - v.z) / d * R; }
        }
        if (this.town.inWater(x, z)) break;
        p.x = x; p.z = z;
      }
    }
    p.speed = speed;
    p.phase += dt * (speed > 0 ? 3 + speed * 1.6 : 0);
    const g = this.town.ground(p.x, p.z) + .12;
    if (input.jump && p.y <= g + .05) p.vy = 4.6;
    p.vy -= 14 * dt; p.y += p.vy * dt;
    if (p.y <= g) { p.y = g; p.vy = 0; }
    this.mayor.visible = true;
    this.mayor.position.set(p.x, p.y, p.z);
    this.mayor.rotation.set(0, p.yaw, 0);
    this.mayor.pose('walk', p.phase, speed);
    this.mayorShadow.visible = true;
    this.mayorShadow.position.set(p.x, g + .06, p.z);
  }

  drive(dt, input) {
    const v = this.ride, bike = v.kind === 'bike';
    const max = bike ? 8.5 : 36, acc = bike ? 3.2 : 8.5;
    const gas = input.gas, brake = input.brake;
    if (gas) v.v += (v.v < 0 ? 14 : acc * Math.max(0, 1 - v.v / max)) * dt;
    if (brake) v.v -= (v.v > .3 ? (bike ? 7 : 15) : bike ? 1.5 : 4) * dt;
    if (input.hand) v.v -= Math.sign(v.v) * Math.min(Math.abs(v.v), 9 * dt);
    v.v -= v.v * (gas || brake ? .012 : bike ? .35 : .28) * dt;
    if (!gas && !brake && Math.abs(v.v) < .25) v.v = 0;
    v.v = clamp(v.v, bike ? -1.5 : -7, max);
    const want = clamp(input.steer, -1, 1);
    v.steer += (want - v.steer) * Math.min(1, dt * (want ? 6 : 10));
    const lock = (bike ? .55 : .62) / (1 + Math.abs(v.v) / (input.hand ? 26 : 11));
    v.yaw -= v.steer * lock * v.v / (bike ? 1.1 : 2.6) * dt * (input.hand ? 1.35 : 1);

    const steps = Math.ceil(Math.abs(v.v) * dt / .4) || 1;
    const probes = bike ? [[0, .55], [0, -.55]] : [[.75, 1.8], [-.75, 1.8], [0, 2], [.75, -1.8], [-.75, -1.8], [0, -2], [.85, 0], [-.85, 0]];
    for (let s = 0; s < steps; s++) {
      const ox = v.x, oz = v.z;
      v.x += Math.sin(v.yaw) * v.v * dt / steps; v.z += Math.cos(v.yaw) * v.v * dt / steps;
      let hit = false;
      const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
      for (const [sx, sz] of probes) {
        const x = v.x + sx * cos + sz * sin, z = v.z - sx * sin + sz * cos;
        const [nx, nz, h] = this.town.collide(x, z, bike ? .3 : .22);
        if (h) { v.x += nx - x; v.z += nz - z; hit = true; }
      }
      for (const o of this.vehicles.concat(this.traffic)) {
        if (o === v) continue;
        const d = Math.hypot(v.x - o.x, v.z - o.z), R = (v.len + o.len) * .34;
        if (d < R && d > .01) {
          v.x = o.x + (v.x - o.x) / d * R; v.z = o.z + (v.z - o.z) / d * R; hit = true;
          if (o.kind === 'bike' && !bike) { o.x -= (v.x - o.x) * .5; o.z -= (v.z - o.z) * .5; this.seat(o); }
        }
      }
      if (this.town.inWater(v.x, v.z)) { v.x = ox; v.z = oz; v.v = 0; this.ui.toast('Do vody nie!'); break; }
      if (hit) {
        if (Math.abs(v.v) > 5) { this.ui.crash(Math.abs(v.v)); v.v *= -.18; break; }
        v.v *= Math.pow(.2, dt / steps);
      }
    }
    for (const w of this.walkers) if (Math.hypot(w.x - v.x, w.z - v.z) < 2.6 && Math.abs(v.v) > 1) {  // they always jump clear
      const dx = w.x - v.x, dz = w.z - v.z, d = Math.hypot(dx, dz) || 1;
      w.x = v.x + dx / d * 3; w.z = v.z + dz / d * 3; w.jump = .5;
    }
    this.seat(v);
    for (const w of v.model.wheels) w.rotation.x += v.v * dt / .33;
    for (const s of v.model.steerPivots) s.rotation.y = -v.steer * lock;
    if (v.model.body) v.model.body.rotation.z = -v.steer * Math.min(1, Math.abs(v.v) / 20) * .05;
    this.p.x = v.x; this.p.z = v.z; this.p.y = v.y; this.p.speed = Math.abs(v.v);
    this.mayorShadow.visible = false;
    this.mayor.visible = bike;
    if (bike) {
      v.model.rotation.z = v.steer * Math.min(1, Math.abs(v.v) / 8) * .25;
      this.p.phase += v.v * dt * 1.7;
      this.mayor.position.copy(v.model.position);
      this.mayor.rotation.copy(v.model.rotation);
      this.mayor.pose('bike', this.p.phase, v.v);
    }
  }

  /* ----- other people ----- */
  randomSegment(min, max, test) {
    const [ci, cj] = chunkOf(this.p.x, this.p.z), list = [];
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const c = this.town.chunks.get(ck(i, j));
      if (c) for (const s of c.roads) if (test(s.r)) { const d = Math.hypot(s.a[0] - this.p.x, s.a[1] - this.p.z); if (d > min && d < max) list.push(s); }
    }
    return list[Math.random() * list.length | 0];
  }

  updateTraffic(dt) {
    if (this.traffic.length < 5 && Math.random() < dt * 1.5) {
      const s = this.randomSegment(60, 220, r => /^(primary|secondary|tertiary|residential|unclassified|trunk)$/.test(r.type));
      if (s) {
        const r = s.r;
        let i = 0, bd = 1e9;
        r.p.forEach((q, k) => { const d = Math.hypot(q[0] - s.a[0], q[1] - s.a[1]); if (d < bd) { bd = d; i = k; } });
        const dir = r.t.oneway === 'yes' || Math.random() < .5 ? 1 : -1;
        if (i + dir >= 0 && i + dir < r.p.length) {
          const t = this.add('car', r.p[i][0], r.p[i][1], 0, CAR_TYPES[Math.random() * 4 | 0], CAR_COLORS[Math.random() * 8 | 0]);
          this.vehicles.pop();
          Object.assign(t, { road: r, i: i + dir, dir, cx: r.p[i][0], cz: r.p[i][1], v: 8 });
          this.traffic.push(t);
        }
      }
    }
    for (let n = this.traffic.length - 1; n >= 0; n--) {
      const t = this.traffic[n];
      const q = t.road.p[t.i];
      let dx = q[0] - t.cx, dz = q[1] - t.cz, l = Math.hypot(dx, dz);
      // brake for the mayor and other vehicles ahead
      const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw);
      let block = false;
      for (const o of [this.p, ...this.vehicles, ...this.traffic]) {
        if (o === t) continue;
        const ax = o.x - t.x, az = o.z - t.z, ahead = ax * fx + az * fz;
        if (ahead > 0 && ahead < 9 && Math.abs(ax * fz - az * fx) < 1.7) { block = true; break; }
      }
      t.v += ((block ? 0 : 9) - t.v) * Math.min(1, dt * (block ? 6 : 1.2));
      let move = t.v * dt, dead = false;
      while (move > l) {
        move -= l; t.cx = t.road.p[t.i][0]; t.cz = t.road.p[t.i][1];
        let ni = t.i + t.dir;
        if (ni < 0 || ni >= t.road.p.length) {
          const opts = (this.ends.get(this.key(t.road.p[t.i])) || []).filter(([r]) => r !== t.road);
          const pick = opts[Math.random() * opts.length | 0];
          if (!pick) { dead = true; break; }
          const [r, i] = pick;
          let dir = r.t.oneway === 'yes' || Math.random() < .5 ? 1 : -1;
          if (i + dir < 0 || i + dir >= r.p.length) dir = -dir;
          if (i + dir < 0 || i + dir >= r.p.length || (r.t.oneway === 'yes' && dir < 0)) { dead = true; break; }
          t.road = r; t.dir = dir; ni = i + dir;
        }
        t.i = ni;
        dx = t.road.p[ni][0] - t.cx; dz = t.road.p[ni][1] - t.cz; l = Math.hypot(dx, dz);
      }
      if (!dead && l > .01) {
        t.cx += dx / l * move; t.cz += dz / l * move;
        const lane = Math.min(1.7, t.road.w * .25);
        const tx = t.cx - dz / l * lane, tz = t.cz + dx / l * lane;
        const k = Math.min(1, dt * 6);
        if (!t.x2) { t.x = tx; t.z = tz; t.yaw = Math.atan2(dx, dz); t.x2 = true; }
        t.x += (tx - t.x) * k; t.z += (tz - t.z) * k;
        t.yaw += angle(Math.atan2(dx, dz) - t.yaw) * k;
        this.seat(t);
        for (const w of t.model.wheels) w.rotation.x += t.v * dt / .33;
      }
      if (dead || Math.hypot(t.x - this.p.x, t.z - this.p.z) > 320) { this.remove(t.model); this.traffic.splice(n, 1); }
    }
  }

  updateWalkers(dt) {
    const want = this.night ? 4 : 10;
    if (this.walkers.length < want && Math.random() < dt * 2) {
      const s = this.randomSegment(20, 130, r => /^(footway|pedestrian|residential|living_street|tertiary|secondary)$/.test(r.type));
      if (s) {
        const cols = [0x6b2d2d, 0x2d4a6b, 0x3d5a35, 0x444444, 0x7a6245, 0x5b3a6e, 0xa8781f];
        const col = cols[Math.random() * cols.length | 0];
        const model = person({ suit: col, trousers: 0x2b2b30, hair: [0x2a1d14, 0x6b4a2a, 0x999590, 0xc9a86a][Math.random() * 4 | 0], coat: true });
        model.scale.setScalar(.92 + Math.random() * .12);
        this.scene.add(model);
        const off = /foot|pedes/.test(s.r.type) ? 0 : s.r.w / 2 + 1.1;
        this.walkers.push({ model, s, u: Math.random(), dir: Math.random() < .5 ? 1 : -1, off: off * (Math.random() < .5 ? 1 : -1), x: 0, z: 0, phase: 0, jump: 0 });
      }
    }
    for (let n = this.walkers.length - 1; n >= 0; n--) {
      const w = this.walkers[n], { a, b } = w.s;
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      w.u += w.dir * 1.25 * dt / l;
      if (w.u > 1 || w.u < 0) { w.dir *= -1; w.u = clamp(w.u, 0, 1); }
      const tx = a[0] + dx * w.u - dz / l * w.off, tz = a[1] + dz * w.u + dx / l * w.off;
      if (!w.init) { w.x = tx; w.z = tz; w.init = true; }
      w.x += (tx - w.x) * Math.min(1, dt * 2); w.z += (tz - w.z) * Math.min(1, dt * 2);
      w.phase += dt * 5;
      w.jump = Math.max(0, w.jump - dt);
      w.model.position.set(w.x, this.town.ground(w.x, w.z) + .1 + Math.sin(w.jump * 2 * Math.PI) * .5, w.z);
      w.model.rotation.y = Math.atan2(dx * w.dir, dz * w.dir);
      w.model.pose('walk', w.phase, 1.3);
      if (Math.hypot(w.x - this.p.x, w.z - this.p.z) > 180) {
        this.scene.remove(w.model); w.model.traverse(o => o.geometry && o.geometry.dispose()); this.walkers.splice(n, 1);
      }
    }
  }

  /* ----- third-person camera ----- */
  follow(dt, input, camera) {
    const c = this.cam, v = this.ride;
    if (input.lookX || input.lookY) {
      c.yaw -= input.lookX * .0065; c.pitch = clamp(c.pitch + input.lookY * .004, -.12, 1.15); c.idle = 0;
    } else c.idle += dt;
    if (v && c.idle > 1.4 && Math.abs(v.v) > .6) {
      const behind = v.v < -1 ? v.yaw + Math.PI : v.yaw;
      c.yaw += angle(behind - c.yaw) * Math.min(1, dt * 2.6);
      c.pitch += (.2 - c.pitch) * Math.min(1, dt);
    }
    const dist = v ? (v.kind === 'car' ? 7.6 + Math.abs(v.v) * .06 : 5.4) : 4.8;
    const tx = this.p.x, tz = this.p.z, ty = this.p.y + (v ? 1.7 : 1.55);
    const f = [Math.sin(c.yaw), Math.cos(c.yaw)];
    const flat = Math.cos(c.pitch) * dist;
    let cx = tx - f[0] * flat, cz = tz - f[1] * flat;
    // pull the camera in when a wall is between it and the mayor
    let t = 1;
    const walls = new Set([...this.town.wallsNear(tx, tz), ...this.town.wallsNear(cx, cz)]);
    for (const [a, b] of walls) {
      const rx = cx - tx, rz = cz - tz, sx = b[0] - a[0], sz = b[1] - a[1], den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-6) continue;
      const u = ((a[0] - tx) * sz - (a[1] - tz) * sx) / den, w = ((a[0] - tx) * rz - (a[1] - tz) * rx) / den;
      if (u > 0 && u < t && w >= 0 && w <= 1) t = u;
    }
    const tt = t < 1 ? Math.max(.12, t - .5 / dist) : 1;
    cx = tx + (cx - tx) * tt; cz = tz + (cz - tz) * tt;
    let cy = ty + Math.sin(c.pitch) * dist + (1 - tt) * 1.4;
    cy = Math.max(cy, this.town.ground(cx, cz) + .5);
    const goal = new THREE.Vector3(cx, cy, cz);
    if (c.first || c.pos.distanceTo(goal) > 25) { c.pos.copy(goal); c.first = false; }
    else c.pos.lerp(goal, Math.min(1, dt * (tt < 1 ? 22 : 12)));
    camera.position.copy(c.pos);
    camera.lookAt(tx + f[0] * (v ? 3 : 1.4), ty + (v ? .1 : .5), tz + f[1] * (v ? 3 : 1.4));
  }

  teleport(x, z) {
    if (this.ride) { this.ride.v = 0; this.ride = null; }
    const road = this.town.nearestRoad(x, z, false, 180);
    let spot = [x, z];
    if (road) spot = [road.x, road.z];
    [this.p.x, this.p.z] = this.town.collide(spot[0], spot[1], .6);
    this.p.y = this.town.ground(this.p.x, this.p.z) + .12;
    this.cam.first = true;
  }

  // a car brought to the mayor, so he is never stranded
  callCar() {
    if (this.ride) return;
    const road = this.town.nearestRoad(this.p.x, this.p.z, true, 90);
    if (!road) return this.ui.toast('Tu nie je cesta pre auto.');
    const { a, b } = road.seg;
    this.add('car', road.x, road.z, Math.atan2(b[0] - a[0], b[1] - a[1]), 'sedan', 0x1c1e21);
    [this.p.x, this.p.z] = this.town.collide(road.x + 1.8, road.z + .4, .5);
    this.ui.toast('Služobné auto je pristavené.');
  }
}
