import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { bake, archProfile } from '../js/shapes.js';
import { person, car, bicycle, CAR_TYPES } from '../js/models.js';

// the soft shadow under each vehicle is drawn on a canvas; node has none
const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };

const meshes = o => { const out = []; o.traverse(m => m.isMesh && out.push(m)); return out; };
const tris = o => meshes(o).reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);

test('parts of different colours bake into one geometry that keeps their places and colours', () => {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const g = bake([
    { geo: box, color: 0xff0000, matrix: new THREE.Matrix4().makeTranslation(5, 0, 0) },
    { geo: box, color: 0x0000ff, matrix: new THREE.Matrix4().makeTranslation(-5, 0, 0) }
  ]);
  assert.equal(g.attributes.position.count, 72);
  g.computeBoundingBox();
  assert.deepEqual([g.boundingBox.min.x, g.boundingBox.max.x], [-5.5, 5.5]);
  assert.deepEqual([...g.attributes.color.array.slice(0, 3)], [1, 0, 0]);
  assert.deepEqual([...g.attributes.color.array.slice(-3)], [0, 0, 1]);
});

test('a car body is cut out over each wheel', () => {
  const body = [[-2, .34], [2, .34], [2, .8], [-2, 1]];
  const cut = archProfile(body, [1.2, -1.2], .33, .44);
  for (const z of [-1.2, 1.2]) assert.ok(cut.some(([x, y]) => Math.abs(x - z) < 1e-9 && Math.abs(y - .77) < 1e-9), 'arch top at ' + z);
  assert.ok(cut.every(([, y]) => y >= .34 - 1e-9));
  const under = cut.slice(0, -2);
  for (let i = 1; i < under.length; i++) assert.ok(under[i][0] >= under[i - 1][0] - 1e-9, 'underside runs rear to front');
  assert.deepEqual(cut.slice(-2), body.slice(-2));
});

test('every car is detailed yet cheap to draw', () => {
  for (const type of CAR_TYPES) {
    const c = car(type, 0x8d1f22);
    assert.equal(c.wheels.length, 4);
    assert.equal(c.steerPivots.length, 2);
    assert.ok(c.body);
    assert.ok(meshes(c).length <= 7, type + ' ' + meshes(c).length);
    assert.ok(tris(c) > 2000 && tris(c) < 9000, type + ' ' + tris(c));
  }
});

test('a person is one mesh per moving part', () => {
  const p = person({ chain: true });
  assert.ok(meshes(p).length <= 10, String(meshes(p).length));
  assert.ok(tris(p) > 2000 && tris(p) < 8000, String(tris(p)));
  p.pose('walk', Math.PI / 2, 4);
  const box = new THREE.Box3().setFromObject(p);
  assert.ok(box.max.y > 1.8 && box.max.y < 2.05, 'height ' + box.max.y);
  assert.ok(box.min.y > -.15 && box.min.y < .2, 'feet ' + box.min.y);
});

test('the pedals turn in step with the rider: left pedal on top at phase -90 degrees', () => {
  const b = bicycle();
  assert.equal(b.wheels.length, 2);
  b.cranks.rotation.x = -Math.PI / 2;
  b.updateMatrixWorld(true);
  const m = meshes(b.cranks)[0], P = m.geometry.attributes.position, v = new THREE.Vector3();
  let top = new THREE.Vector3(0, -1e9, 0);
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); if (v.y > top.y) top.copy(v); }
  assert.ok(top.x < -.05, `highest point x ${top.x}`);
});
