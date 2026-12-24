import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frontOffset, photoSites, houseExtras } from '../js/house.js';

// wall from (0,0) to (10,0); "outward" (towards the square) is +z
const face = { a: [0, 0], b: [10, 0], parts: [{}] };
const rect = [[0, 0], [10, 0], [10, -9], [0, -9]];
const geo = () => {
  const g = { pts: [] };
  g.tri = (a, b, c) => g.pts.push(a, b, c);
  g.quad = (a, b, c, d) => g.pts.push(a, b, c, d);
  g.box = (x, y, z, w, h, d) => g.pts.push([x, y, z], [x, y + h, z]);
  return g;
};
const site = extra => ({ spec: { no: 't', h: 8, wall: '#fff', roof: '#a00', faces: [face], ...extra }, top: 108, hi: 100, offset: new Map([[face, .1]]), buildings: [{ p: rect }] });
const flat = { surface: () => 100 };

test('a photo sheet stands just proud of the furthest jutting wall', () => {
  assert.ok(Math.abs(frontOffset(face, [rect]) - .07) < 1e-9);
  assert.ok(Math.abs(frontOffset(face, [[...rect, [5, .4]]]) - .47) < 1e-9);
});

test('only houses that are on the map get a site, with eaves above the highest ground', () => {
  const town = { buildings: [{ id: 88082232, p: [[-10.9, -77.5], [3, -61.4], [8, -70]] }], terrain: { surface: (x) => x < 0 ? 200 : 201 } };
  const sites = photoSites(town);
  assert.deepEqual(sites.map(s => s.spec.no), ['1']);
  assert.equal(sites[0].top, 201 + 11.5);
});

test('the roof ridge runs behind the front, above the eaves', () => {
  const solid = geo(), roofs = geo();
  houseExtras(site({ rise: 3 }), solid, roofs, flat, false);
  const ys = roofs.pts.map(p => p[1]);
  assert.ok(Math.abs(Math.max(...ys) - 111) < 1e-9);
  assert.ok(roofs.pts.filter(p => p[1] === Math.max(...ys)).every(p => Math.abs(p[2] + 4.5) < 1e-9));
  assert.ok(Math.min(...ys) > 107.7);
});

test('dormers sit on the front roof slope, one per window', () => {
  const plain = geo(), withD = geo();
  houseExtras(site({}), geo(), plain, flat, false);
  houseExtras(site({ dormers: { n: 3, wall: '#fff', roof: '#000' } }), withD, geo(), flat, false);
  const boxes = withD.pts;
  assert.equal(new Set(boxes.filter(p => p[1] > 108).map(p => p[0].toFixed(0))).size >= 3, true);
  assert.ok(boxes.every(p => p[2] < .1 && p[2] > -4.5));
});

test('balconies and awnings stick out towards the square at the right height', () => {
  const solid = geo(), roofs = geo();
  houseExtras(site({ balconies: [{ u: [.4, .6], v: .5 }], awnings: [{ u: [0, 1], v: .4, depth: 2, c: '#eee' }] }), solid, roofs, flat, false);
  const out = [...solid.pts, ...roofs.pts].filter(p => p[2] > .5);
  assert.ok(out.length > 0);
  assert.ok(out.every(p => p[1] < 106));
});
