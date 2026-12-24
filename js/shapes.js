// Small geometry helpers for the mayor, cars and bicycles.
import * as THREE from '../vendor/three.module.min.js';

// merges coloured parts into one geometry, so a detailed model is still only a few draw calls
export function bake(parts) {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), turn = new THREE.Matrix3(), c = new THREE.Color();
  for (const { geo, color, matrix } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal;
    turn.getNormalMatrix(matrix); c.set(color);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(matrix); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(turn).normalize(); nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  out.userData.shared = true;      // cached and reused: never disposed with one model
  return out;
}

// a car's side profile is [rear bottom, front bottom, ...over the top]; cut a half circle over each wheel
export function archProfile(profile, wheels, wheelY = .33, r = .44) {
  const [start, end, ...top] = profile, base = start[1], under = [start];
  for (const z of [...wheels].sort((a, b) => a - b)) for (let k = 0; k <= 8; k++) {
    const a = Math.PI * (1 - k / 8);
    under.push([z + r * Math.cos(a), Math.max(base, wheelY + r * Math.sin(a))]);
  }
  return [...under, end, ...top];
}

/* a list of parts that is baked into one mesh at the end */
export function parts() {
  const list = [], q = new THREE.Quaternion(), e = new THREE.Euler(), up = new THREE.Vector3(0, 1, 0);
  const add = (geo, color, at = [0, 0, 0], rot = [0, 0, 0], size = [1, 1, 1]) => {
    list.push({ geo, color, matrix: new THREE.Matrix4().compose(new THREE.Vector3(...at), q.setFromEuler(e.set(...rot)).clone(), new THREE.Vector3(...size)) });
  };
  // a round bar from a to b
  add.tube = (a, b, r, color, sides = 6) => {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
    const matrix = new THREE.Matrix4().compose(A.addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new THREE.Vector3(1, 1, 1));
    list.push({ geo: new THREE.CylinderGeometry(r, r, len, sides), color, matrix });
  };
  add.list = list;
  return add;
}
