import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHURCHES, frame, local, stageQuads, spireTris, inTower } from '../js/churches.js';

// real footprints from OpenStreetMap, in game metres
const FOOT = {
  87533236: [[-30.4,-6.7],[-32.7,-5.3],[-31.1,-2.7],[-29.5,-0.2],[-27.3,-1.5],[-25.7,0.9],[-20.7,0.9],[1,-10.9],[0.7,-11.4],[1.4,-14.3],[9.8,-19.6],[1.3,-34.6],[-9.5,-28.5],[-8.2,-26.5],[-29.2,-14.1],[-31.9,-9.2]],
  62070996: [[-37.5,65.6],[-36.1,64.6],[-37.1,63.3],[-36,62.4],[-38.3,59.6],[-40.7,56.7],[-41.9,57.6],[-47.4,62],[-51,57.6],[-57.5,63],[-70.4,73.6],[-78.6,80.6],[-78.7,81.5],[-74,87.3],[-75.5,88.5],[-73.5,90.8],[-72.1,89.6],[-67.4,95.3],[-66.5,95.4],[-49.7,81.4],[-47.7,80.3],[-37.6,71.4],[-36.8,70],[-37.8,68.1],[-37,66.2]],
  89230218: [[-366.5,-269.7],[-350.8,-253.5],[-346.7,-250.3],[-345.3,-252.1],[-343.1,-251.4],[-341.7,-252.1],[-339.4,-255.1],[-337.9,-255.8],[-339,-257.5],[-337.5,-259.2],[-341.1,-262.9],[-356.4,-279.6],[-358.6,-278.9],[-361.5,-278.4],[-364.2,-276.5],[-365.7,-272],[-365.5,-270.6]]
};
const inside = (x, z, p) => {
  let odd = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) odd = !odd;
  return odd;
};
const by = name => CHURCHES.find(c => c.name === name);

test('all three churches are described with their real map ids', () => {
  assert.deepEqual(CHURCHES.map(c => c.id).sort(), [62070996, 87533236, 89230218]);
});

test('each tower front sits on the edge of its church and looks outward', () => {
  for (const c of CHURCHES) {
    const f = frame(c), [ix, iz] = f.at(0, -2.5), [ox, oz] = f.at(0, 2.5);
    assert.ok(inside(ix, iz, FOOT[c.id]), c.name + ': behind the front should be church');
    assert.ok(!inside(ox, oz, FOOT[c.id]), c.name + ': in front should be open air');
  }
});

test('the Catholic tower stands at the south-west end, facing the square to the west', () => {
  const f = frame(by('catholic')), [x, z] = f.at(0, 0);
  assert.ok(x < -28 && z > -6 && z < 0, `front at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  assert.ok(f.out[0] < 0, 'faces west');
});

test('photo points become metres from the middle of the front and above the ground', () => {
  const c = by('catholic');
  assert.deepEqual(local(c, {}, [c.cx, c.ground]), [0, 0]);
  const [u, h] = local(c, {}, [c.cx + c.sx * 2, c.ground - c.sy * 10]);
  assert.ok(Math.abs(u - 2) < 1e-9 && Math.abs(h - 10) < 1e-9);
});

test('a panel can sit farther back with its own scale', () => {
  const [u, h] = local(by('catholic'), { cx: 500, sx: 50, sy: 100, ground: 1800 }, [600, 1300]);
  assert.deepEqual([u, h], [2, 5]);
});

test('a tower stage has four walls that face away from the tower and wear the same photo', () => {
  const c = by('catholic'), s = c.stages[0], faces = stageQuads(c, s);
  assert.equal(faces.length, 4);
  const w = (s.x1 - s.x0) / c.sx, mid = -w / 2;
  for (const q of faces) {
    const [a, b, t] = q.p;
    const n = [(b[1] - a[1]) * (t[2] - a[2]) - (b[2] - a[2]) * (t[1] - a[1]), 0, (b[0] - a[0]) * (t[1] - a[1]) - (b[1] - a[1]) * (t[0] - a[0])];
    const centre = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];          // [u, d]
    assert.ok(n[0] * centre[0] + n[2] * (centre[1] - mid) > 0, 'normal points outward');
    assert.deepEqual(q.uv[0], [s.x0 / c.size[0], 1 - s.y1 / c.size[1]]);
    assert.deepEqual(q.uv[2], [s.x1 / c.size[0], 1 - s.y0 / c.size[1]]);
  }
  assert.ok(Math.max(...faces.flatMap(q => q.p.map(p => p[2]))) <= 1e-9, 'front wall is the front plane');
});

test('spires reach the height seen in the photo and stay as narrow', () => {
  for (const c of CHURCHES) {
    const pts = spireTris(c).flat();
    const top = Math.max(...pts.map(p => p[1]));
    assert.ok(Math.abs(top - (c.ground - c.spire.profile.at(-1)[0]) / c.sy) < 1e-9, c.name);
    assert.ok(top > 28 && top < 45, `${c.name} is ${top.toFixed(1)} m tall`);
    const widest = Math.max(...c.spire.profile.map(p => p[1])) / c.sx;
    for (const [u] of pts) assert.ok(Math.abs(u) <= widest + 1e-9);
  }
});

test('panel outlines stay inside their photo', () => {
  for (const c of CHURCHES) for (const p of c.panels) for (const [x, y] of p.outline)
    assert.ok(x >= 0 && x <= c.size[0] && y >= 0 && y <= c.size[1], `${c.name} ${x},${y}`);
});

test('map walls that the tower already covers are left out, the nave walls stay', () => {
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  for (const c of CHURCHES) assert.ok(inTower(c, ...mid(c.a, c.b)), c.name + ': its own front edge');
  const cath = by('catholic');
  assert.ok(inTower(cath, ...mid([-30.4, -6.7], [-32.7, -5.3])), 'porch side wall');
  assert.ok(!inTower(cath, ...mid([-20.7, .9], [1, -10.9])), 'long nave wall');
  assert.ok(!inTower(cath, ...mid([-29.2, -14.1], [-31.9, -9.2])), 'front corner');
  assert.ok(!inTower(by('reformed'), ...mid([-57.5, 63], [-70.4, 73.6])), 'reformed side');
});

test('the Catholic side gables stand clear of the footprint walls behind them', () => {
  // the mapped walls either side of the porch are 2.6 m and 2.8 m behind the front; cornices stick out 0.2 m
  const c = CHURCHES.find(c => c.name === 'catholic');
  assert.ok(c.panels.find(p => p.name === 'gable').d > -2.6 + .25);
});
