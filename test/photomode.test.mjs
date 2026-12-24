import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoName, dataUrlBytes } from '../js/photomode.js';

test('a saved picture is named after the town and the moment', () => {
  assert.equal(photoName(new Date(2026, 11, 24, 9, 5, 7)), 'rimavska-sobota-2026-12-24-090507.jpg');
});

test('a canvas data address turns back into the picture bytes', () => {
  const bytes = dataUrlBytes('data:image/jpeg;base64,' + Buffer.from([255, 216, 0, 7]).toString('base64'));
  assert.deepEqual([...bytes], [255, 216, 0, 7]);
});
