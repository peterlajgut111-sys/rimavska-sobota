// The three churches, measured on one front photograph each (Wikimedia Commons).
// Photo positions are pixels on a measuring copy `size` large, cut from the fraction `region`.
// Local coordinates: u to the right and d towards the viewer in metres from the middle of the
// tower front, h above the ground.

export const CHURCHES = [
  {
    name: 'catholic', id: 87533236, a: [-32.7, -5.3], b: [-29.5, -.2],
    photo: 'Rimavská Sobota - Kostol sv. Jána Krstiteľa -001.jpg', width: 3840,
    size: [1000, 2025], region: [.38, .09, .78, .63], ground: 1895, sx: 61.5, sy: 61.5, cx: 452,
    wall: '#f1eee3', inset: '#eed586', tower: '#e6b95c', roof: '#b9573a', trim: '#f4f1e8', frames: '#7a4334',
    stages: [
      { x0: 264, x1: 624, y0: 1560, y1: 1895 },
      { x0: 293, x1: 624, y0: 1235, y1: 1560 },
      { x0: 291, x1: 624, y0: 915, y1: 1235 },
      { x0: 280, x1: 629, y0: 880, y1: 915 },
      { x0: 291, x1: 613, y0: 575, y1: 880 },
      { x0: 264, x1: 624, y0: 500, y1: 575 }
    ],
    spire: { sides: 8, color: '#7d2f30', cross: true, profile: [[500, 126], [470, 131], [445, 138], [400, 147], [345, 138], [310, 96], [296, 68], [265, 64], [232, 44], [200, 23], [145, 20], [105, 23], [90, 7], [68, 3]] },
    panels: [
      { name: 'pediment', d: .06, outline: [[258, 1320], [258, 1250], [300, 1190], [370, 1155], [448, 1143], [540, 1155], [610, 1190], [645, 1240], [645, 1320]] },
      { name: 'crest', d: -.2, outline: [[360, 505], [380, 480], [405, 455], [452, 440], [505, 455], [525, 480], [545, 505]] },
      { name: 'gable', d: -2.3, cx: 505, mirror: true, outline: [[630, 1895], [896, 1895], [896, 1310], [888, 1244], [885, 1184], [824, 1172], [784, 1149], [757, 1117], [744, 1068], [720, 1030], [680, 1001], [630, 992]] }
    ],
    skirts: [{ y0: 1495, y1: 1562, width: 400, out: .7, color: '#5d4a47' }],
    roofs: [
      { front: -2.9, back: -7.2, u0: -6.3, u1: 6.3, h: 9.5, rise: 4.4 },
      { front: -6.9, back: -33, u0: -8.8, u1: 9.3, h: 9.5, rise: 5.6, hipFront: true, hipBack: true },
      { front: -31.6, back: -44.2, u0: -9.7, u1: 7.7, h: 9.5, rise: 5.2, hipFront: true, hipBack: true }
    ],
    windows: { w: 1.7, h: 2.3, sill: 5.6, every: 7 }
  },
  {
    name: 'reformed', id: 62070996, a: [-36, 62.4], b: [-40.7, 56.7],
    photo: 'Rimavská Sobota - kostol reformovanej cirkvi-2.jpg', width: 1920,
    size: [1000, 2222], region: [.2, .03, .8, .9], ground: 1990, sx: 48, sy: 48, cx: 480,
    wall: '#e9cc9c', inset: null, tower: '#e9cc9c', roof: '#a9452f', trim: '#f3f0ea', frames: '#f3f0ea',
    stages: [
      { x0: 299, x1: 656, y0: 1663, y1: 1990 },
      { x0: 315, x1: 648, y0: 1100, y1: 1663 },
      { x0: 325, x1: 632, y0: 1083, y1: 1100 },
      { x0: 344, x1: 616, y0: 552, y1: 1083 },
      { x0: 330, x1: 605, y0: 520, y1: 552 }
    ],
    pinnacles: { y0: 456, y1: 520, color: '#3a2f2c' },
    spire: { sides: 8, color: '#2c3037', profile: [[520, 66], [384, 66], [378, 57], [250, 30], [170, 9], [130, 4], [118, 10], [104, 3], [40, 1]] },
    panels: [
      { name: 'porch', d: .06, outline: [[299, 1668], [299, 1650], [478, 1600], [656, 1650], [656, 1668]] },
      {
        name: 'gable', d: -7.5, cx: 523, sx: 41.8, sy: 48.6,
        outline: [[130, 1990], [130, 1463], [523, 970], [917, 1439], [917, 1990]],
        // a kiosk, parked cars, a tree and the next house stand in front of the nave
        paint: [{ x0: 130, x1: 298, y0: 1645, y1: 1990, c: '#e9cc9c' }, { x0: 657, x1: 917, y0: 1440, y1: 1990, c: '#e9cc9c' }, { x0: 880, x1: 917, y0: 1440, y1: 1990, c: '#f3f0ea' }]
      }
    ],
    roofs: [{ front: -7.7, back: -46, u0: -9.6, u1: 9.6, h: 11, rise: 10, hipBack: true }],
    windows: { w: 1.5, h: 4.6, sill: 3.6, every: 6.5 }
  },
  {
    name: 'lutheran', id: 89230218, a: [-342.9, -251.1], b: [-338.5, -255.5],
    photo: 'Rimavská Sobota - Evanjelický kostol (3).jpg', width: 1920,
    size: [1000, 2191], region: [.2, .1, .8, .95], ground: 1743, sx: 41, sy: 41, cx: 488,
    wall: '#ebe5cd', inset: null, tower: '#e2dcc4', roof: '#8e4a3a', trim: '#f4f1e6', frames: '#5a4034',
    stages: [
      { x0: 360, x1: 616, y0: 1100, y1: 1743 },
      { x0: 360, x1: 616, y0: 870, y1: 1100 },
      { x0: 371, x1: 608, y0: 575, y1: 870 },
      { x0: 397, x1: 579, y0: 470, y1: 575, sides: 8 },
      { x0: 397, x1: 587, y0: 350, y1: 470, sides: 8 }
    ],
    spire: { sides: 8, color: '#b7c4ca', cross: true, profile: [[350, 95], [320, 92], [295, 70], [270, 38], [200, 18], [110, 9], [70, 4], [40, 2]] },
    panels: [
      { name: 'front', d: .08, cx: 484, outline: [[240, 1743], [240, 1350], [300, 1310], [360, 1292], [484, 1245], [610, 1292], [668, 1310], [728, 1350], [728, 1743]] },
      { name: 'upper', d: -.35, cx: 484, outline: [[262, 1355], [262, 1215], [285, 1180], [300, 1130], [360, 1118], [610, 1118], [690, 1140], [712, 1215], [712, 1355]] }
    ],
    roofs: [{ front: -1.2, back: -30, u0: -7, u1: 7, h: 9.6, rise: 6, hipBack: true }],
    windows: { w: 1.6, h: 4, sill: 3, every: 6.5 }
  }
];

// where the church stands: the middle of its tower front, and which way it looks
export function frame(c) {
  const dx = c.b[0] - c.a[0], dz = c.b[1] - c.a[1], L = Math.hypot(dx, dz);
  const right = [dx / L, dz / L], out = [-dz / L, dx / L];
  const mx = (c.a[0] + c.b[0]) / 2, mz = (c.a[1] + c.b[1]) / 2;
  return { right, out, at: (u, d) => [mx + right[0] * u + out[0] * d, mz + right[1] * u + out[1] * d] };
}

// photo pixel -> [u, h]
export function local(c, p, [x, y]) {
  return [(x - (p.cx ?? c.cx)) / (p.sx ?? c.sx), ((p.ground ?? c.ground) - y) / (p.sy ?? c.sy)];
}

export const uvOf = (c, x, y) => [x / c.size[0], 1 - y / c.size[1]];
const axisOf = c => -(c.stages[0].x1 - c.stages[0].x0) / c.sx / 2;

// is this map position inside the tower? (its stages stand there instead of the plain walls)
export function inTower(c, x, z) {
  const f = frame(c), [mx, mz] = f.at(0, 0), w = (c.stages[0].x1 - c.stages[0].x0) / c.sx;
  const u = (x - mx) * f.right[0] + (z - mz) * f.right[1], d = (x - mx) * f.out[0] + (z - mz) * f.out[1];
  return Math.abs(u) < w / 2 + .8 && d > -w + .3 && d < 1.5;
}

// the walls of one tower stage as quads (bottom left, bottom right, top right, top left)
export function stageQuads(c, s) {
  const n = s.sides || 4, W = (s.x1 - s.x0) / c.sx, r = W / 2, axis = axisOf(c);
  const half = n === 4 ? r : r * Math.tan(Math.PI / n);            // half the length of one side
  const h0 = (c.ground - s.y1) / c.sy, h1 = (c.ground - s.y0) / c.sy;
  return Array.from({ length: n }, (_, k) => {
    const a = k * 2 * Math.PI / n, cos = Math.cos(a), sin = Math.sin(a);
    const at = (t, h) => [t * cos + r * sin, h, axis - t * sin + r * cos];
    // every side wears the part of the front photo that looks like it
    let t0 = -half, t1 = half;
    if (n === 8 && k % 2) [t0, t1] = k % 4 === 1 ? [half, r] : [-r, -half];
    const xa = s.x0 + (t0 + r) / W * (s.x1 - s.x0), xb = s.x0 + (t1 + r) / W * (s.x1 - s.x0);
    return {
      p: [at(-half, h0), at(half, h0), at(half, h1), at(-half, h1)],
      uv: [uvOf(c, xa, s.y1), uvOf(c, xb, s.y1), uvOf(c, xb, s.y0), uvOf(c, xa, s.y0)]
    };
  });
}

// onion domes and spires, turned from the outline in the photo
export function spireTris(c) {
  const { sides, profile } = c.spire, axis = axisOf(c), tris = [];
  const ring = ([y, w], k) => {
    const a = (k - .5) * 2 * Math.PI / sides, r = w / c.sx / Math.cos(Math.PI / sides);
    const u = Math.min(w / c.sx, Math.max(-w / c.sx, Math.sin(a) * r));
    return [u, (c.ground - y) / c.sy, axis + Math.cos(a) * r];
  };
  for (let i = 0; i + 1 < profile.length; i++) for (let k = 0; k < sides; k++) {
    const a = ring(profile[i], k), b = ring(profile[i], k + 1), d = ring(profile[i + 1], k + 1), e = ring(profile[i + 1], k);
    tris.push([a, b, d], [a, d, e]);
  }
  return tris;
}
