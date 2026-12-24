import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homography, invert, planFace, paintShapes, FACADES } from '../js/facades.js';

const close = (a, b, eps = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < eps, `${a} != ${b}`));
const Q = [[3, 0], [7, 0], [10, 10], [0, 10]];   // a wall seen from below: narrower at the top

test('homography puts the unit square corners on the photo corners', () => {
  const H = homography(Q);
  close(H(0, 0), Q[0]); close(H(1, 0), Q[1]); close(H(1, 1), Q[2]); close(H(0, 1), Q[3]);
});

test('homography is perspective correct: the middle lands where the diagonals cross', () => {
  close(homography(Q)(.5, .5), [5, 20 / 7]);
});

test('invert undoes homography', () => {
  close(invert(Q)(...homography(Q)(.3, .8)), [.3, .8]);
});

const simple = { a: [0, 0], b: [10, 0], parts: [{ photo: 'x', size: [100, 100], q: [[10, 20], [90, 20], [90, 90], [10, 90]] }] };

test('planFace covers the whole wall with texture coordinates inside the crop', () => {
  const [m] = planFace(simple);
  const us = m.verts.map(v => v.u), vs = m.verts.map(v => v.v);
  close([Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], [0, 1, 0, 1]);
  for (const v of m.verts) assert.ok(v.s >= -1e-9 && v.s <= 1 + 1e-9 && v.t >= -1e-9 && v.t <= 1 + 1e-9);
  close(m.crop, [.1, .2, .9, .9]);
  const bottomLeft = m.verts.find(v => v.u === 0 && v.v === 0);
  close([bottomLeft.s, bottomLeft.t], [0, 0]);      // t counts upwards, as textures do
});

test('a gable above the eaves gets its own geometry and widens the crop', () => {
  const face = { ...simple, parts: [{ ...simple.parts[0], crown: [[30, 20], [50, 5], [70, 20]] }] };
  const [m] = planFace(face);
  assert.ok(Math.max(...m.verts.map(v => v.v)) > 1.15);
  close(m.crop, [.1, .05, .9, .9]);
  assert.equal(m.tris.length % 3, 0);
  assert.ok(m.tris.every(i => i < m.verts.length));
});

test('every photographed wall is tiled left to right with no gap or overlap', () => {
  for (const b of FACADES) for (const face of b.faces) {
    let at = 0;
    for (const p of face.parts) {
      const [u0, u1] = p.u || [0, 1];
      assert.ok(Math.abs(u0 - at) < 1e-3, `${b.no}: part starts at ${u0}, expected ${at}`);
      at = u1;
    }
    assert.ok(Math.abs(at - 1) < 1e-3, `${b.no}: ends at ${at}`);
    assert.ok(Math.hypot(face.b[0] - face.a[0], face.b[1] - face.a[1]) > 2, `${b.no}: wall too short`);
  }
});

test('every corner list is a convex quad in the order TL, TR, BR, BL', () => {
  for (const b of FACADES) for (const face of b.faces) for (const p of face.parts) {
    for (let i = 0; i < 4; i++) {
      const a = p.q[i], c = p.q[(i + 1) % 4], d = p.q[(i + 2) % 4];
      const turn = (c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0]);
      assert.ok(turn > 0, `${b.no} ${p.photo}: corner ${i} turns the wrong way`);
    }
  }
});

test('every gable outline sits above its eaves and inside its wall', () => {
  for (const b of FACADES) for (const face of b.faces) for (const p of face.parts) {
    if (!p.crown) continue;
    const inv = invert(p.q);
    for (const pt of p.crown) {
      const [s, t] = inv(...pt);
      assert.ok(t < .06 && s > -.05 && s < 1.05, `${b.no}: ${pt} maps to ${s.toFixed(2)},${t.toFixed(2)}`);
    }
  }
});

test('planning every real wall gives finite geometry', () => {
  for (const b of FACADES) for (const face of b.faces) for (const m of planFace(face)) {
    assert.ok(m.verts.every(v => [v.u, v.v, v.s, v.t].every(Number.isFinite)), b.no);
    assert.ok(m.verts.every(v => v.v < 2.2), `${b.no}: gable implausibly tall`);
  }
});

test('painted-over areas are placed on the cut-out piece of photo', () => {
  const face = { ...simple, parts: [{ ...simple.parts[0], paint: [{ u: [0, 1], v: [0, .5], c: '#000' }] }] };
  const [shape] = paintShapes(planFace(face)[0]);
  assert.equal(shape.c, '#000');
  shape.pts.forEach((p, i) => close(p, [[0, 1], [1, 1], [1, .5], [0, .5]][i]));
});

test('paint is clipped to the stretch of wall its photo covers', () => {
  const part = { ...simple.parts[0], u: [.5, 1], paint: [{ u: [0, .75], v: [0, 1], c: 'red' }, { u: [0, .4], v: [0, 1], c: 'blue' }] };
  const shapes = paintShapes(planFace({ ...simple, parts: [part] })[0]);
  assert.deepEqual(shapes.map(s => s.c), ['red']);
  close(shapes[0].pts.map(p => p[0]), [0, .5, .5, 0]);
});
