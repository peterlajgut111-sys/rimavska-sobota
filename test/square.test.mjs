import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SQUARE, PAVING, rowAlong, squareLamps, inSquare, nearSquare, bandLines, houseSide } from '../js/square.js';
import { inPoly } from '../js/features.js';

test('a row of trees runs down the middle of a lawn strip, 5 m apart', () => {
  // 30 m x 4 m strip turned 45 degrees
  const c = Math.SQRT1_2, strip = [[-15, -2], [15, -2], [15, 2], [-15, 2]].map(([u, v]) => [u * c - v * c, u * c + v * c]);
  const row = rowAlong(strip, 5);
  assert.ok(row.length >= 5 && row.length <= 7, String(row.length));
  for (const [x, z] of row) assert.ok(inPoly(x, z, strip));
  for (let i = 1; i < row.length; i++) assert.ok(Math.abs(Math.hypot(row[i][0] - row[i - 1][0], row[i][1] - row[i - 1][1]) - 5) < 1e-6);
});

test('a lawn too small for a row still gets one tree', () => {
  assert.equal(rowAlong([[0, 0], [2, 0], [2, 2], [0, 2]], 5).length, 1);
});

test('the square holds its own memorial and fountain but not the churches\' surroundings far away', () => {
  assert.ok(inSquare(9, 27), 'fountain');
  assert.ok(inSquare(-9, 3), 'war memorial');
  assert.ok(!inSquare(-340, -253), 'Lutheran church is elsewhere');
});

test('lamp posts stand on the paving, spread around the square', () => {
  const lamps = squareLamps();
  assert.ok(lamps.length >= 12 && lamps.length <= 30, String(lamps.length));
  for (const [x, z] of lamps) assert.ok(inPoly(x, z, SQUARE), `${x},${z}`);
});

test('the roads that run along the square count as part of it', () => {
  assert.ok(nearSquare(-16, -67), 'road corner on the boundary');
  assert.ok(nearSquare(22, -25), 'another corner');
  assert.ok(nearSquare(0, 0), 'middle');
  assert.ok(!nearSquare(40, -55), 'well outside');
  assert.ok(!nearSquare(-340, -253), 'other end of town');
});

test('light stone bands form a grid that reaches every part of the square', () => {
  const lines = bandLines();
  const dir = ([[x1, z1], [x2, z2]]) => Math.atan2(z2 - z1, x2 - x1);
  const along = lines.filter(l => Math.abs(Math.sin(dir(l) - PAVING.angle)) < 1e-6);
  const across = lines.filter(l => Math.abs(Math.cos(dir(l) - PAVING.angle)) < 1e-6);
  assert.equal(along.length + across.length, lines.length, 'two perpendicular families only');
  const dist = (x, z, [a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    return Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / l;
  };
  for (const [x, z] of SQUARE) for (const family of [along, across])
    assert.ok(Math.min(...family.map(l => dist(x, z, l))) <= PAVING.spacing / 2 + 1e-6, `${x},${z}`);
});

test('a road on the edge of the square has its house side pointing away from the paving', () => {
  for (const [a, b] of [[[-16, -67], [22, -25]], [[22, -25], [-16, -67]], [[-58, 23], [-84, -5]]]) {
    const [nx, nz] = houseSide(a, b);
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    assert.ok(Math.abs(Math.hypot(nx, nz) - 1) < 1e-9);
    assert.ok(!inSquare(mx + nx * 3, mz + nz * 3));
    assert.ok(inSquare(mx - nx * 3, mz - nz * 3));
  }
});
