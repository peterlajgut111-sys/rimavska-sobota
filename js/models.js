// The mayor (a cartoon character, not a likeness), cars and bicycles. All face +Z.
import * as THREE from '../vendor/three.module.min.js';

const mats = new Map();
const M = (color, basic = false) => {
  const k = color + (basic ? 'b' : '');
  if (!mats.has(k)) mats.set(k, basic ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }));
  return mats.get(k);
};
const box = (w, h, d, color, x = 0, y = 0, z = 0, basic) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(color, basic));
  m.position.set(x, y, z); return m;
};
const ball = (r, color, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), M(color));
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m;
};
const tube = (a, b, r, color) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), M(color));
  m.position.copy(A).addScaledVector(d, .5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
};

export function person({ suit = 0x1c2a4a, trousers = 0x18223a, hair = 0x8f8b86, chain = false, coat = false } = {}) {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const limb = (x, y, len, w, color, endColor, endH) => {
    const hip = new THREE.Group(); hip.position.set(x, y, 0);
    hip.add(box(w, len / 2, w, color, 0, -len / 4, 0));
    const knee = new THREE.Group(); knee.position.y = -len / 2;
    knee.add(box(w * .9, len / 2 - endH, w * .9, color, 0, -(len / 2 - endH) / 2, 0));
    knee.add(box(w, endH, endH > .1 ? w : w * 1.7, endColor, 0, -len / 2 + endH / 2, endH > .1 ? 0 : w * .3));
    hip.add(knee); hip.knee = knee; body.add(hip); return hip;
  };
  const legs = [limb(-.13, .92, .92, .19, trousers, 0x141414, .09), limb(.13, .92, .92, .19, trousers, 0x141414, .09)];
  const arms = [limb(-.33, 1.47, .68, .13, suit, 0xe3b394, .11), limb(.33, 1.47, .68, .13, suit, 0xe3b394, .11)];
  const torso = new THREE.Group(); body.add(torso);
  torso.add(box(.5, .6, .28, suit, 0, 1.21, 0));
  torso.add(box(.54, .14, .3, suit, 0, 1.46, 0));
  if (coat) torso.add(box(.52, .28, .3, suit, 0, .84, 0));
  torso.add(box(.18, .3, .02, 0xf4f4f4, 0, 1.36, .145));
  torso.add(box(.055, .3, .02, 0xa61e22, 0, 1.33, .158));
  if (chain) {   // mayor's chain of office
    for (let i = 0; i <= 10; i++) {
      const u = i / 10 * 2 - 1;
      torso.add(ball(.022, 0xe3b530, u * .2, 1.21 + u * u * .29, .17));
    }
    const medal = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .025, 14), M(0xf1c232));
    medal.rotation.x = Math.PI / 2; medal.position.set(0, 1.16, .172); torso.add(medal);
  }
  const head = new THREE.Group(); head.position.y = 1.7; torso.add(head);
  head.add(box(.1, .1, .1, 0xd9a587, 0, -.14, 0));
  head.add(ball(.15, 0xe3b394, 0, 0, 0, .95, 1.1, 1));
  head.add(ball(.155, hair, 0, .045, -.022, 1.02, 1, 1.02));
  head.add(ball(.135, 0xe3b394, 0, -.012, .03, .93, 1.02, 1));
  head.add(box(.03, .022, .02, 0x222222, -.05, .015, .158), box(.03, .022, .02, 0x222222, .05, .015, .158));
  head.add(box(.03, .06, .04, 0xd69f80, 0, -.025, .17));
  head.add(box(.07, .012, .02, 0x9c5a4a, 0, -.085, .15));

  root.pose = (mode, phase, speed) => {
    const s = Math.sin(phase), amp = Math.min(1, speed / 4);
    body.position.set(0, 0, 0); body.rotation.set(0, 0, 0);
    for (let i = 0; i < 2; i++) {
      const sg = i ? -1 : 1;
      if (mode === 'bike') {
        const p = phase + (i ? Math.PI : 0);
        legs[i].rotation.x = -1.15 + Math.sin(p) * .34; legs[i].knee.rotation.x = 1.25 + Math.cos(p) * .34;
        arms[i].rotation.x = -.95; arms[i].knee.rotation.x = -.15;
      } else {
        legs[i].rotation.x = s * sg * .75 * amp; legs[i].knee.rotation.x = Math.max(0, -Math.cos(phase) * sg) * 1.1 * amp;
        arms[i].rotation.x = -s * sg * .6 * amp; arms[i].knee.rotation.x = -.2 - .6 * amp * (speed > 3 ? 1 : 0);
      }
    }
    if (mode === 'bike') { body.position.set(0, .06, -.12); torso.rotation.x = .38; torso.position.set(0, .07, -.34); arms.forEach(a => a.position.z = .22); }
    else { torso.rotation.x = speed > 3 ? .12 : 0; torso.position.set(0, Math.abs(s) * .03 * amp, 0); arms.forEach(a => a.position.z = 0); }
  };
  return root;
}

const CAR = {
  hatch: { len: 3.95, body: [[-1.95, .34], [1.95, .34], [2, .7], [1.55, .86], [.75, .98], [-1.95, 1.02]], glass: [[-1.9, 1], [.78, .97], [.1, 1.46], [-1.55, 1.48]], roof: [-1.55, .1, 1.47] },
  sedan: { len: 4.4, body: [[-2.2, .34], [2.15, .34], [2.2, .68], [1.7, .85], [.85, .96], [-1.45, .98], [-2.2, .9]], glass: [[-1.5, .96], [.9, .95], [.2, 1.42], [-.85, 1.43]], roof: [-.85, .2, 1.42] },
  suv: { len: 4.3, body: [[-2.15, .42], [2.1, .42], [2.15, .92], [1.5, 1.1], [.8, 1.18], [-2.15, 1.22]], glass: [[-2.1, 1.2], [.85, 1.17], [.3, 1.72], [-1.95, 1.74]], roof: [-1.95, .3, 1.72] },
  van: { len: 4.6, body: [[-2.3, .42], [2.25, .42], [2.3, .95], [1.6, 1.25], [-2.3, 1.3]], glass: [[-.2, 1.25], [1.65, 1.23], [1.05, 1.95], [-.2, 1.97]], roof: [-.2, 1.05, 1.95], cargo: true }
};
const extrudeCache = new Map();
function extrude(pts, width, key) {
  if (!extrudeCache.has(key)) {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(s, { depth: width - .1, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: 1 });
    g.rotateY(-Math.PI / 2); g.translate((width - .1) / 2, 0, 0);
    extrudeCache.set(key, g);
  }
  return extrudeCache.get(key);
}
export const CAR_TYPES = Object.keys(CAR);
export const CAR_COLORS = [0xc8ccd0, 0xf2f2f0, 0x1c1e21, 0x8d1f22, 0x1f4a7c, 0x55585e, 0x2f6b46, 0xd9a41c];
const wheelGeo = new THREE.CylinderGeometry(.33, .33, .24, 16).rotateZ(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(.19, .19, .26, 8).rotateZ(Math.PI / 2);
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
export function blob(w, d) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  m.rotation.x = -Math.PI / 2; m.position.y = .2; return m;
}

export function car(type = 'hatch', color = 0xc8ccd0) {
  const def = CAR[type], root = new THREE.Group(), body = new THREE.Group();
  root.add(body, blob(2.8, def.len + 1));
  body.add(new THREE.Mesh(extrude(def.body, 1.78, type + 'b'), M(color)));
  body.add(new THREE.Mesh(extrude(def.glass, 1.6, type + 'g'), M(0x1d2a36)));
  const [r0, r1, ry] = def.roof;
  body.add(box(1.58, .09, r1 - r0 + .08, color, 0, ry + .02, (r0 + r1) / 2));
  if (def.cargo) body.add(box(1.76, .75, 2.1, color, 0, 1.62, -1.22));
  else body.add(box(1.66, ry - .98, .1, color, 0, (ry + .98) / 2, (r0 + r1) / 2 - .2));
  const half = def.len / 2;
  for (const s of [-.6, .6]) {
    body.add(box(.36, .15, .06, 0xfff6d5, s, .66, half + .06, true));
    body.add(box(.3, .15, .06, 0xd0201c, s, .78, -half - .06, true));
  }
  body.add(box(.9, .2, .05, 0x15171a, 0, .52, half + .07));
  body.add(box(.52, .12, .02, 0xffffff, 0, .46, half + .1, true), box(.52, .12, .02, 0xffffff, 0, .62, -half - .1, true));
  body.add(box(.07, .12, .02, 0x1c4fc4, -.23, .46, half + .112, true), box(.07, .12, .02, 0x1c4fc4, -.23, .62, -half - .112, true));
  for (const s of [-.98, .98]) body.add(box(.16, .11, .2, color, s, 1.06, def.glass[1][0] - .05));
  const wheels = [], steer = [];
  for (const [x, z, front] of [[-.8, half - .72, 1], [.8, half - .72, 1], [-.8, -half + .72, 0], [.8, -half + .72, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, .33, z);
    const w = new THREE.Group();
    w.add(new THREE.Mesh(wheelGeo, M(0x151515)), new THREE.Mesh(hubGeo, M(0xaeb2b7)), box(.27, .06, .3, 0x6d7176));
    pivot.add(w); root.add(pivot); wheels.push(w); if (front) steer.push(pivot);
  }
  root.wheels = wheels; root.steerPivots = steer; root.body = body;
  return root;
}

export function bicycle(color = 0xb8231f) {
  const root = new THREE.Group(), wheels = [];
  for (const z of [-.55, .55]) {
    const w = new THREE.Group(); w.position.set(0, .34, z);
    w.add(new THREE.Mesh(new THREE.TorusGeometry(.32, .028, 6, 22).rotateY(Math.PI / 2), M(0x141414)));
    w.add(new THREE.Mesh(new THREE.TorusGeometry(.29, .009, 4, 22).rotateY(Math.PI / 2), M(0xb9bec4)));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; w.add(tube([0, Math.sin(a) * .29, Math.cos(a) * .29], [0, -Math.sin(a) * .29, -Math.cos(a) * .29], .004, 0xb9bec4)); }
    root.add(w); wheels.push(w);
  }
  const bb = [0, .32, -.02], seat = [0, .82, -.22], headT = [0, .82, .36], rear = [0, .34, -.55], front = [0, .34, .55];
  for (const [a, b] of [[bb, seat], [bb, headT], [seat, headT], [bb, rear], [seat, rear], [headT, front]]) root.add(tube(a, b, .022, color));
  root.add(tube(headT, [0, 1.02, .32], .018, 0x333333), tube([-.28, 1.02, .32], [.28, 1.02, .32], .018, 0x222222));
  root.add(box(.11, .05, .26, 0x1a1a1a, 0, .9, -.24), tube(seat, [0, .9, -.23], .018, 0x333333));
  root.add(blob(.9, 1.9));
  root.wheels = wheels; root.steerPivots = [];
  return root;
}
