// The mayor (a cartoon character, not a likeness), cars and bicycles. All face +Z.
import * as THREE from '../vendor/three.module.min.js';
import { bake, parts, archProfile } from './shapes.js';

const matte = new THREE.MeshLambertMaterial({ vertexColors: true });
const paint = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x555555 });
const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
const cache = new Map();
// one mesh from a list of parts, built once for each key
const mesh = (key, build, material = matte) => {
  if (!cache.has(key)) { const add = parts(); build(add); cache.set(key, bake(add.list)); }
  return new THREE.Mesh(cache.get(key), material);
};

const cube = new THREE.BoxGeometry(1, 1, 1);
const sphere = new THREE.SphereGeometry(1, 14, 10);
const dot = new THREE.SphereGeometry(1, 7, 5);
const oval = new THREE.SphereGeometry(1, 10, 7);
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 4, 9);
const cyl = (r1, r2, h, n = 14) => new THREE.CylinderGeometry(r1, r2, h, n);

/* ---------- people ---------- */
export function person({ suit = 0x1c2a4a, trousers = 0x18223a, hair = 0x8f8b86, chain = false, coat = false } = {}) {
  const key = [suit, trousers, hair, chain, coat].join('|');
  const skin = 0xe3b394, shade = 0xd39a7e, shoe = 0x141414, white = 0xf4f4f2;
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);

  const leg = x => {
    const hip = new THREE.Group(); hip.position.set(x, .92, 0);
    hip.add(mesh('thigh|' + trousers, p => p(capsule(.095, .3), trousers, [0, -.22, 0])));
    const knee = new THREE.Group(); knee.position.y = -.46;
    knee.add(mesh('shin|' + trousers, p => {
      p(capsule(.078, .3), trousers, [0, -.19, 0]);
      p(cyl(.082, .088, .05, 10), trousers, [0, -.37, 0]);
      p(oval, shoe, [0, -.415, .055], [0, 0, 0], [.09, .058, .165]);       // shoe
      p(oval, 0x2a2522, [0, -.452, .055], [0, 0, 0], [.093, .022, .17]);     // sole
    }));
    hip.add(knee); hip.knee = knee; body.add(hip); return hip;
  };
  const arm = side => {
    const shoulder = new THREE.Group(); shoulder.position.set(side * .31, 1.47, 0);
    shoulder.add(mesh('upper|' + suit, p => p(capsule(.072, .22), suit, [0, -.15, 0])));
    const elbow = new THREE.Group(); elbow.position.y = -.33;
    elbow.add(mesh('fore|' + suit + side, p => {
      p(capsule(.062, .18), suit, [0, -.11, 0]);
      p(cyl(.052, .052, .03, 10), white, [0, -.245, 0]);                    // shirt cuff
      p(oval, skin, [0, -.305, 0], [0, 0, 0], [.04, .062, .048]);         // hand
      p(capsule(.015, .035), skin, [-side * .025, -.29, .042], [.5, 0, 0]);  // thumb
    }));
    shoulder.add(elbow); shoulder.knee = elbow; body.add(shoulder); return shoulder;
  };
  const legs = [leg(-.12), leg(.12)];
  const arms = [arm(-1), arm(1)];

  const torso = new THREE.Group(); body.add(torso);
  torso.add(mesh('torso|' + key, p => {
    p(capsule(.2, .3), suit, [0, 1.21, 0], [0, 0, 0], [1.12, 1, .72]);
    p(capsule(.085, .38), suit, [0, 1.45, 0], [0, 0, Math.PI / 2], [1, 1, .9]);   // shoulders
    p(cyl(.185, .2, .16, 16), trousers, [0, .93, 0], [0, 0, 0], [1.08, 1, .76]);    // hips
    p(cyl(.2, .2, .045, 16), 0x111111, [0, 1.0, 0], [0, 0, 0], [1.1, 1, .76]);      // belt
    p(cube, 0xc9a227, [0, 1.0, .155], [0, 0, 0], [.07, .045, .02]);                 // buckle
    if (coat) p(cyl(.215, .25, .34, 16), suit, [0, .88, 0], [0, 0, 0], [1.1, 1, .76]);
    // white shirt front, collar, tie and jacket lapels
    p(new THREE.ConeGeometry(.09, .28, 3), white, [0, 1.37, .128], [Math.PI, 0, 0], [1, 1, .25]);
    for (const s of [-1, 1]) {
      p(cube, white, [s * .042, 1.515, .135], [0, 0, s * .6], [.07, .035, .025]);
      p(cube, suit, [s * .1, 1.36, .15], [0, s * .25, s * .36], [.055, .27, .022]);
      p(cube, 0x10131c, [s * .1, 1.14, .149], [0, 0, 0], [.09, .014, .012]);       // pocket
    }
    p(cube, 0xa61e22, [0, 1.345, .158], [0, 0, 0], [.04, .22, .014]);
    p(cube, 0xa61e22, [0, 1.47, .158], [0, 0, 0], [.052, .042, .02]);
    for (const y of [1.16, 1.08]) p(dot, 0x0c0e14, [0, y, .152], [0, 0, 0], [.018, .018, .012]);
    p(cyl(.062, .068, .1, 12), shade, [0, 1.56, 0]);                                // neck
    if (chain) {   // mayor's chain of office
      const link = new THREE.TorusGeometry(.028, .008, 3, 8);
      for (let i = 0; i <= 14; i++) {
        const u = i / 14 * 2 - 1;
        p(link, 0xe3b530, [u * .185, 1.19 + u * u * .3, .178 - u * u * .025], [0, 0, i % 2 ? .5 : -.5]);
      }
      p(cyl(.068, .068, .022, 18), 0xf1c232, [0, 1.14, .185], [Math.PI / 2, 0, 0]);
      p(cyl(.042, .042, .028, 14), 0xa61e22, [0, 1.14, .187], [Math.PI / 2, 0, 0]);
      p(dot, 0xf6e27a, [0, 1.14, .203], [0, 0, 0], [.016, .022, .006]);
    }
  }));
  const head = new THREE.Group(); head.position.y = 1.72; torso.add(head);
  head.add(mesh('head|' + hair, p => {
    p(new THREE.SphereGeometry(1, 20, 14), skin, [0, 0, 0], [0, 0, 0], [.14, .165, .142]);
    p(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * .5), hair, [0, .03, -.016], [-.58, 0, 0], [.152, .165, .156]);  // hair on top
    p(sphere, hair, [0, .02, -.052], [0, 0, 0], [.138, .125, .106]);                  // and at the back
    for (const s of [-1, 1]) {
      p(dot, shade, [s * .14, -.008, 0], [0, 0, 0], [.022, .038, .028]);            // ears
      p(dot, white, [s * .048, .018, .127], [0, 0, 0], [.024, .017, .012]);
      p(dot, 0x2a2018, [s * .048, .018, .138], [0, 0, 0], [.01, .01, .005]);
      p(cube, hair, [s * .05, .055, .134], [0, 0, -s * .1], [.052, .012, .014]);       // eyebrows
    }
    p(capsule(.018, .034), shade, [0, -.022, .142], [-.25, 0, 0]);                     // nose
    p(new THREE.TorusGeometry(.038, .006, 4, 10, Math.PI * .7), 0x9c5a4a, [0, -.054, .133], [0, 0, Math.PI * 1.15]);  // smile
  }));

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

/* ---------- cars ---------- */
const CAR = {
  hatch: { len: 3.95, body: [[-1.95, .34], [1.95, .34], [2.02, .56], [1.98, .74], [1.6, .87], [.75, .99], [-1.9, 1.03], [-2, .8]], glass: [[-1.9, 1], [.78, .97], [.34, 1.36], [.05, 1.47], [-1.45, 1.49], [-1.72, 1.38]], roof: [-1.5, .08, 1.47] },
  sedan: { len: 4.4, body: [[-2.18, .34], [2.15, .34], [2.22, .56], [2.16, .72], [1.75, .86], [.85, .97], [-1.45, .99], [-2.12, .93], [-2.22, .66]], glass: [[-1.52, .96], [.9, .95], [.45, 1.32], [.15, 1.43], [-.8, 1.45], [-1.08, 1.34]], roof: [-.85, .18, 1.43] },
  suv: { len: 4.3, body: [[-2.14, .42], [2.1, .42], [2.18, .68], [2.14, .94], [1.55, 1.11], [.8, 1.19], [-2.1, 1.23], [-2.18, .9]], glass: [[-2.08, 1.2], [.85, 1.17], [.5, 1.56], [.26, 1.72], [-1.85, 1.75], [-2.02, 1.6]], roof: [-1.9, .28, 1.72] },
  van: { len: 4.6, body: [[-2.28, .42], [2.25, .42], [2.34, .72], [2.28, .98], [1.62, 1.26], [-2.3, 1.3]], glass: [[-.25, 1.25], [1.66, 1.23], [1.32, 1.68], [1.02, 1.96], [-.25, 1.98]], roof: [-.25, 1.02, 1.95], cargo: true }
};
export const CAR_TYPES = Object.keys(CAR);
export const CAR_COLORS = [0xc8ccd0, 0xf2f2f0, 0x1c1e21, 0x8d1f22, 0x1f4a7c, 0x55585e, 0x2f6b46, 0xd9a41c];

// a side profile given as [z, y] points, made solid across the width with rounded edges
function slab(points, width, bevel = .08) {
  const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel * .8, bevelThickness: bevel, bevelOffset: -bevel * .8, bevelSegments: 3 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2 - bevel, 0, 0);
  return g;
}

const DARK = 0x17191c, CHROME = 0xc6cbd1, GLASS = 0x243443;
function carShell(p, def, color) {
  const half = def.len / 2, axle = half - .72, [r0, r1, ry] = def.roof;
  p(slab(archProfile(def.body, [-axle, axle]), 1.8, .14), color);
  p(slab(def.glass, 1.6, .08), GLASS);
  p(slab([[r0 - .05, ry - .04], [r1 + .06, ry - .04], [r1 - .06, ry + .07], [(r0 + r1) / 2, ry + .1], [r0 + .08, ry + .07]], 1.58, .1), color);
  const g = def.glass, rearTop = g[g.length - 1], front = g[1];
  for (const s of [-1, 1]) {
    const x = s * .8;
    p.tube([x, front[1], front[0]], [x - s * .03, ry, r1], .045, color);                       // windscreen pillar
    p.tube([x, g[0][1], g[0][0] + .06], [x - s * .03, ry, r0 + .05], def.cargo ? .05 : .085, color);   // rear pillar
    const mid = def.cargo ? .5 : (r0 + r1) / 2 - .1;
    p(cube, color, [s * .805, (ry + .98) / 2, mid], [0, 0, 0], [.035, ry - .98, .09]);          // middle pillar
    // door gaps, handles, side strip and mirrors
    for (const z of [front[0] - .12, mid, r0 + .2]) if (z > -axle + .46 && z < axle - .46) p(cube, DARK, [s * .9, .7, z], [0, 0, 0], [.012, .52, .012]);
    for (const z of [mid + .2, r0 + .48]) p(cube, CHROME, [s * .905, .87, z], [0, 0, 0], [.02, .03, .14]);
    p(cube, DARK, [s * .9, .45, 0], [0, 0, 0], [.03, .09, (axle - .5) * 2]);
    p.tube([s * .84, 1.02, front[0] - .12], [s * .99, 1.08, front[0] - .14], .022, DARK);
    p(sphere, color, [s * 1.02, 1.1, front[0] - .14], [0, 0, 0], [.09, .075, .06]);
    for (const z of [-axle, axle]) p(cyl(.45, .45, .02, 16), 0x0b0c0d, [s * .56, .33, z], [0, 0, Math.PI / 2]);   // inside of the wheel arch
  }
  p(cube, DARK, [0, .4, 0], [0, 0, 0], [1.3, .2, def.len - .5]);                                 // underside
  for (const [z, s] of [[half - .02, 1], [-half + .02, -1]]) {
    p(capsule(.085, 1.5), DARK, [0, .45, z], [0, 0, Math.PI / 2], [1, 1, .9]);                   // bumpers
    p(cube, 0xffffff, [0, s > 0 ? .5 : .66, z + s * .095], [0, 0, 0], [.52, .12, .012]);          // number plate
    p(cube, 0x1c4fc4, [-.232, s > 0 ? .5 : .66, z + s * .103], [0, 0, 0], [.055, .12, .004]);
    for (let i = 0; i < 4; i++) p(cube, DARK, [-.12 + i * .09 + (i > 1 ? .03 : 0), s > 0 ? .5 : .66, z + s * .103], [0, 0, 0], [.045, .07, .004]);
  }
  p(cube, DARK, [0, .68, half + .02], [0, 0, 0], [.82, .17, .06]);                               // grille
  for (const y of [.64, .7]) p(cube, CHROME, [0, y, half + .055], [0, 0, 0], [.76, .014, .012]);
  p(new THREE.TorusGeometry(.045, .012, 6, 12), CHROME, [0, .68, half + .062]);
  p.tube([-.55, .37, -half + .1], [-.55, .37, -half - .1], .045, 0x6d7176, 8);                    // exhaust
  p.tube([-.4, ry + .06, r0 + .3], [-.4, ry + .34, r0 + .12], .008, DARK, 4);                     // aerial
  if (def.cargo) {
    p(slab([[-2.3, 1.26], [-.25, 1.26], [-.25, 2.0], [-2.24, 2.0]], 1.8, .1), color);
    p(cube, DARK, [0, 1.62, -2.31], [0, 0, 0], [.012, .68, .012]);
  }
}
function carLights(p, def) {
  const half = def.len / 2;
  for (const s of [-1, 1]) {
    p(sphere, 0xfff6d5, [s * .61, .7, half - .02], [0, s * .25, 0], [.19, .085, .06]);
    p(dot, 0xf2a33a, [s * .8, .69, half - .05], [0, 0, 0], [.045, .05, .04]);
    p(cube, 0xd0201c, [s * .66, .83, -half - .0], [0, 0, 0], [.3, .15, .06]);
    p(cube, 0xf2a33a, [s * .66, .72, -half - .0], [0, 0, 0], [.3, .05, .055]);
  }
}
function wheelParts(p) {
  p(new THREE.TorusGeometry(.243, .087, 8, 22), 0x151515, [0, 0, 0], [0, Math.PI / 2, 0], [1, 1, 1.25]);
  p(cyl(.175, .175, .14, 18), 0x33363a, [0, 0, 0], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) {
    p(new THREE.TorusGeometry(.165, .018, 5, 20), CHROME, [s * .085, 0, 0], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; p.tube([s * .085, 0, 0], [s * .085, Math.sin(a) * .16, Math.cos(a) * .16], .024, CHROME, 5); }
    p(dot, 0xe4e8ec, [s * .095, 0, 0], [0, 0, 0], [.028, .05, .05]);
  }
}

const shadowMat = (() => {
  let m;
  return () => {
    if (m) return m;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  };
})();
export function blob(w, d) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shadowMat());
  m.rotation.x = -Math.PI / 2; m.position.y = .2; return m;
}

export function car(type = 'hatch', color = 0xc8ccd0) {
  const def = CAR[type], root = new THREE.Group(), body = new THREE.Group();
  root.add(body, blob(2.8, def.len + 1));
  body.add(mesh(`car|${type}|${color}`, p => carShell(p, def, color), paint), mesh('lights|' + type, p => carLights(p, def), glow));
  const half = def.len / 2, wheels = [], steer = [];
  for (const [x, z, front] of [[-.8, half - .72, 1], [.8, half - .72, 1], [-.8, -half + .72, 0], [.8, -half + .72, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, .33, z);
    const w = mesh('wheel', wheelParts, paint);
    pivot.add(w); root.add(pivot); wheels.push(w); if (front) steer.push(pivot);
  }
  root.wheels = wheels; root.steerPivots = steer; root.body = body;
  return root;
}

/* ---------- bicycle ---------- */
function bikeFrame(p, color) {
  const bb = [0, .32, -.02], seat = [0, .82, -.22], headTop = [0, .9, .34], headLow = [0, .74, .38];
  for (const [a, b, r] of [[bb, seat, .022], [bb, headLow, .025], [seat, headTop, .022], [headLow, headTop, .028]]) p.tube(a, b, r, color, 8);
  for (const x of [-.055, .055]) {
    p.tube([x * .4, .32, -.02], [x, .34, -.55], .013, color);       // chain stays
    p.tube([x * .4, .78, -.21], [x, .34, -.55], .012, color);       // seat stays
    p.tube([x * .5, .73, .39], [x, .34, .55], .016, color);         // fork
    p.tube([x * 5, 1.04, .3], [x * 3, 1.04, .33], .024, 0x111111);  // grips
    p.tube([x * 3.6, 1.04, .35], [x * 3.6, .99, .41], .007, 0x9aa0a6, 4);   // brake levers
  }
  p.tube(headTop, [0, 1.04, .32], .016, 0x9aa0a6);
  p.tube([-.28, 1.04, .3], [.28, 1.04, .3], .014, 0x9aa0a6);
  p.tube(seat, [0, .9, -.235], .015, 0x9aa0a6);
  p(sphere, 0x17120f, [0, .915, -.25], [0, 0, 0], [.075, .028, .12]);
  p(cube, 0x17120f, [0, .912, -.15], [0, 0, 0], [.035, .03, .1]);
  for (const x of [-.04, .04]) { p.tube([x, .35, -.55], [x, .31, -.02], .005, 0x555a60, 4); }
  p.tube([.04, .39, -.55], [.04, .43, -.02], .005, 0x555a60, 4);    // chain
  p(cyl(.045, .045, .02, 10), 0x6d7176, [.04, .34, -.55], [0, 0, Math.PI / 2]);
  for (const [z, from, to] of [[-.55, .55, 3.0], [.55, .75, 2.2]]) {     // mudguards
    const n = 7;
    for (let i = 0; i < n; i++) {
      const at = k => { const a = from + (to - from) * k / n; return [0, .34 + Math.sin(a) * .375, z + Math.cos(a) * .375]; };
      p.tube(at(i), at(i + 1), .022, color, 5);
    }
  }
  p(dot, 0xfffbe0, [0, .86, .45], [0, 0, 0], [.035, .035, .03]);     // front lamp
  p(cube, 0xd0201c, [0, .66, -.83], [0, 0, 0], [.05, .03, .02]);     // rear reflector
}
function bikeWheel(p) {
  const turn = [0, Math.PI / 2, 0];
  p(new THREE.TorusGeometry(.312, .028, 7, 28), 0x161616, [0, 0, 0], turn);
  p(new THREE.TorusGeometry(.282, .01, 4, 28), 0xc2c7cc, [0, 0, 0], turn);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI; p.tube([0, Math.sin(a) * .28, Math.cos(a) * .28], [0, -Math.sin(a) * .28, -Math.cos(a) * .28], .0035, 0xc2c7cc, 3); }
  p(cyl(.028, .028, .09, 8), 0x9aa0a6, [0, 0, 0], [0, 0, Math.PI / 2]);
}
function bikeCranks(p) {
  p(new THREE.TorusGeometry(.085, .01, 4, 18), 0xaeb3b8, [.045, 0, 0], [0, Math.PI / 2, 0]);
  p(cyl(.022, .022, .16, 8), 0x6d7176, [0, 0, 0], [0, 0, Math.PI / 2]);
  for (const [x, z] of [[-1, .17], [1, -.17]]) {      // left pedal forward, right pedal back
    p.tube([x * .075, 0, 0], [x * .075, 0, z], .012, 0x8b9096);
    p(cube, 0x1b1b1b, [x * .125, 0, z], [0, 0, 0], [.095, .028, .07]);
  }
}

export function bicycle(color = 0xb8231f) {
  const root = new THREE.Group(), wheels = [];
  for (const z of [-.55, .55]) {
    const w = mesh('bikewheel', bikeWheel, paint); w.position.set(0, .34, z);
    root.add(w); wheels.push(w);
  }
  const cranks = new THREE.Group(); cranks.position.set(0, .32, -.02);
  cranks.add(mesh('cranks', bikeCranks, paint));
  root.add(mesh('frame|' + color, p => bikeFrame(p, color), paint), cranks, blob(.9, 1.9));
  root.wheels = wheels; root.steerPivots = []; root.cranks = cranks;
  return root;
}
