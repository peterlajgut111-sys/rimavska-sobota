// Real house fronts on Hlavné námestie, taken from freely licensed photos on Wikimedia Commons.
// Each photo is straightened onto its own wall: `q` lists the wall's corners in the photo
// (top left, top right, bottom right, bottom left), measured on a copy `size` pixels large.
// Walls run from `a` to `b` (world metres), left to right as seen from the square.

/* ---------- perspective maths ---------- */
// maps (0,0) (1,0) (1,1) (0,1) onto the four corners q
function matrix(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
const apply = (m, s, t) => { const w = m[6] * s + m[7] * t + m[8]; return [(m[0] * s + m[1] * t + m[2]) / w, (m[3] * s + m[4] * t + m[5]) / w]; };

export function homography(q) { const m = matrix(q); return (s, t) => apply(m, s, t); }

export function invert(q) {
  const [a, b, c, d, e, f, g, h, i] = matrix(q);
  const m = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
  return (x, y) => apply(m, x, y);
}

// pixel positions on the measuring copy -> fractions of the original photo
export function toImage(part, [x, y]) {
  const [W, H] = part.size, [x0, y0, x1, y1] = part.region || [0, 0, 1, 1];
  return [x0 + x / W * (x1 - x0), y0 + y / H * (y1 - y0)];
}

// wall coordinates (u along the wall, v up from the ground, 1 = eaves) <-> photo
export function mapping(part) {
  const q = part.q.map(p => toImage(part, p));
  const [u0, u1] = part.u || [0, 1], [s0, s1] = part.s || [0, 1];
  const H = homography(q), inv = invert(q);
  return {
    photoAt: (u, v) => H(s0 + (u - u0) / (u1 - u0) * (s1 - s0), 1 - v),
    wallAt: p => { const [s, t] = inv(...toImage(part, p)); return [u0 + (s - s0) / (s1 - s0) * (u1 - u0), 1 - t]; }
  };
}

// one mesh per photo part: wall positions, texture coordinates and the piece of photo to cut out
export function planFace(face) {
  return face.parts.map(part => {
    const M = mapping(part), [u0, u1] = part.u || [0, 1];
    const verts = [], tris = [];
    const grid = (nu, nv, at) => {
      const base = verts.length;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const [u, v] = at(i / nu, j / nv), [x, y] = M.photoAt(u, v);
        verts.push({ u, v, x, y });
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const p = base + j * (nu + 1) + i;
        tris.push(p, p + 1, p + nu + 2, p, p + nu + 2, p + nu + 1);
      }
    };
    grid(16, 10, (i, j) => [u0 + (u1 - u0) * i, j]);
    if (part.crown) {                         // gables and parapets that stand above the eaves
      const top = part.crown.map(M.wallAt).map(([u, v]) => [u, Math.max(1, v)]);
      for (let k = 0; k + 1 < top.length; k++) {
        const [a, b] = [top[k], top[k + 1]];
        grid(4, 4, (i, j) => { const u = a[0] + (b[0] - a[0]) * i, v = a[1] + (b[1] - a[1]) * i; return [u, 1 + (v - 1) * j]; });
      }
    }
    const clamp = n => Math.min(1, Math.max(0, n));
    const xs = verts.map(p => p.x), ys = verts.map(p => p.y);
    const crop = [clamp(Math.min(...xs)), clamp(Math.min(...ys)), clamp(Math.max(...xs)), clamp(Math.max(...ys))];
    for (const p of verts) {
      p.s = (p.x - crop[0]) / (crop[2] - crop[0]);
      p.t = 1 - (p.y - crop[1]) / (crop[3] - crop[1]);
    }
    return { part, crop, verts, tris };
  });
}

// flat patches that hide parked cars or trees, in fractions of the cut-out piece (y down)
export function paintShapes({ part, crop }) {
  const M = mapping(part), [u0, u1] = part.u || [0, 1];
  const at = (u, v) => { const [x, y] = M.photoAt(u, v); return [(x - crop[0]) / (crop[2] - crop[0]), (y - crop[1]) / (crop[3] - crop[1])]; };
  return (part.paint || []).flatMap(op => {
    const a = Math.max(op.u[0], u0), b = Math.min(op.u[1], u1), [lo, hi] = op.v;
    return b - a > 1e-6 ? [{ c: op.c, pts: [at(a, lo), at(b, lo), at(b, hi), at(a, hi)] }] : [];
  });
}

/* ---------- the photographs ---------- */
const RS = 'Rimavská Sobota - ';
const photo = (name, size, q, extra) => ({ photo: name + '.jpg', size, q, width: 1280, ...extra });
const PAINTED_WINDOW = (u, frame) => [
  { u: [u - .034, u + .034], v: [.555, .665], c: frame },
  { u: [u - .024, u + .024], v: [.572, .665], c: '#333c46' },
  { u: [u - .003, u + .003], v: [.572, .665], c: frame },
  { u: [u - .04, u + .04], v: [.545, .558], c: '#e8ded0' }
];
const SHOPS = (list, v = [.03, .3]) => list.flatMap(([a, b]) => [{ u: [a - .008, b + .008], v: [v[0], v[1] + .012], c: '#6d5142' }, { u: [a, b], v: [v[0] + .02, v[1]], c: '#2e363d' }]);

const HALL_EAST = [[68, 318], [915, 178], [922, 625], [57, 562]];
const HALL_SPLIT = .6167;           // where the two town hall photos meet

export const FACADES = [
  { no: '1', ways: [88082232], h: 11.5, wall: '#ccd3c4', roof: '#55585c', faces: [{ a: [-10.9, -77.5], b: [3, -61.4], parts: [
    photo(RS + 'Hlavné nám.1-', [1000, 666], [[153, 133], [762, 150], [765, 515], [152, 517]], { crown: [[335, 136], [335, 106], [405, 107], [405, 95], [532, 97], [532, 108], [600, 110], [600, 145]] })] }] },

  { no: '2', ways: [31852339], h: 8.8, wall: '#e3e0d4', roof: '#9ba0a4', belfry: { u: .62 }, faces: [{ a: [3, -61.4], b: [15.8, -46.4], parts: [
    photo(RS + 'Župný dom', [1000, 750], [[40, 252], [880, 235], [880, 695], [33, 655]], { u: [0, HALL_SPLIT], crown: [[280, 247], [280, 224], [415, 133], [555, 208], [556, 242]] }),
    photo(RS + 'Župný dom (1)', [1000, 750], HALL_EAST, { u: [HALL_SPLIT, 1], s: [HALL_SPLIT, 1], paint: [{ u: [HALL_SPLIT, 1], v: [0, .13], c: '#c9c2ae' }] })] }] },

  { no: '3', ways: [88083160], h: 9.8, wall: '#d6e4d2', roof: '#463b38', dormers: { n: 5, wall: '#e8efe6', roof: '#332c2b' }, balconies: [{ u: [.41, .73], v: .49 }], faces: [{ a: [23.8, -37.7], b: [32, -28.4], parts: [
    photo(RS + 'Histor. budova - Hlavné nám.', [1000, 750], [[152, 110], [843, 165], [880, 722], [112, 722]])] }] },

  { no: '4', ways: [88084616], h: 10.8, wall: '#d99560', roof: '#b05a36', balconies: [{ u: [.3, .7], v: .545 }], faces: [{ a: [32, -28.4], b: [38.3, -21.6], parts: [
    photo(RS + 'pam. dom - Hlavné nám. 4', [1000, 666], [[262, 62], [686, 62], [690, 563], [262, 563]])] }] },

  { no: '5', ways: [88084622], h: 9.8, wall: '#ece3c4', roof: '#9c4c36', dormers: { n: 4, wall: '#5c3427', roof: '#9c4c36' }, faces: [{ a: [38.3, -21.6], b: [45.2, -13.4], parts: [
    photo(RS + 'pam. dom - Hlavné nám. 4', [1000, 666], [[680, 105], [995, 108], [995, 556], [680, 555]], { u: [0, .768] }),
    photo(RS + 'pam. dom - Hlavné nám. 4', [1000, 666], [[680, 105], [995, 108], [995, 556], [680, 555]], { u: [.768, 1], s: [.698, .99] })] }] },

  { no: '6', ways: [88084620], h: 8.2, wall: '#ead9a2', roof: '#b4603f', faces: [{ a: [45.2, -13.4], b: [51.9, -6.3], parts: [
    photo(RS + 'nám. Hlavné', [1000, 718], [[262, 298], [895, 318], [895, 770], [255, 770]], { region: [.07, .33, .31, .56], width: 1920, paint: [{ u: [0, 1], v: [0, .09], c: '#c7b78a' }] })] }] },

  { no: '7', ways: [88084611], h: 11, wall: '#e8d296', roof: '#66666a', awnings: [{ u: [.01, .97], v: .36, depth: 3, c: '#eadfc4' }], faces: [{ a: [51.9, -6.3], b: [66.1, 10.2], parts: [
    photo(RS + 'Hotel Tatra - ul. SNP 1', [1000, 750], [[45, 290], [648, 112], [655, 750], [40, 722]], { crown: [[148, 259], [150, 213], [232, 190], [250, 140], [290, 118], [335, 133], [345, 140], [448, 105], [462, 108], [462, 168]] })] }] },

  { no: '8', ways: [87628557], h: 9, wall: '#e9e3cc', roof: '#6b4238', rise: 4.5, faces: [{ a: [63.9, 26.3], b: [40.1, 46.2], parts: [
    photo(RS + 'Knižnica Mateja Hrebendu', [1000, 750], [[48, 312], [930, 300], [940, 590], [40, 545]], { crown: [[250, 310], [250, 235], [275, 232], [277, 185], [645, 182], [648, 232], [660, 235], [660, 303]], paint: [{ u: [0, 1], v: [0, .1], c: '#cfc8b4' }] })] }] },

  { no: '9-10', ways: [87630863, 87630860], h: 8.7, wall: '#cd8a68', roof: '#564039', balconies: [{ u: [.72, .86], v: .46 }], faces: [{ a: [40.1, 46.2], b: [23.8, 59.8], parts: [
    photo('RS - Hlavné námestie-4', [1000, 421], [[40, 97], [938, 97], [938, 465], [40, 465]], { region: [.23, .25, .65, .52], width: 1920, sample: [170, 135], paint: [
      { u: [0, .66], v: [0, .665], c: 'sample' }, { u: [.66, 1], v: [0, .27], c: 'sample' }, { u: [.86, 1], v: [.27, .31], c: 'sample' },
      ...[.086, .22, .35, .484].flatMap(u => PAINTED_WINDOW(u, '#ece8dc')), { u: [0, .66], v: [.47, .49], c: '#e3d6c0' },
      ...SHOPS([[.05, .17], [.2, .31], [.36, .46], [.69, .8], [.86, .96]], [.02, .26]), ...SHOPS([[.54, .61]], [0, .29])] })] }] },

  { no: '11', ways: [87630869], h: 9.6, wall: '#e4d4c0', roof: '#4a3935', balconies: [{ u: [.37, .66], v: .6 }], faces: [{ a: [23.8, 59.8], b: [14.7, 67.1], parts: [
    photo(RS + 'Hlavné nám. 11', [1000, 666], [[238, 50], [860, 50], [903, 605], [203, 595]])] }] },

  { no: '12', ways: [87630877], h: 8.4, wall: '#dcb565', roof: '#b2573a', faces: [{ a: [14.7, 67.1], b: [7.6, 72.7], parts: [
    photo('RS - Hlavné námestie-4', [1000, 442], [[558, 100], [955, 100], [955, 470], [558, 470]], { region: [.6, .25, 1, .52], width: 1920, sample: [668, 130], paint: [
      { u: [0, 1], v: [0, .63], c: 'sample' }, ...[.144, .375, .6, .84].flatMap(u => PAINTED_WINDOW(u, '#f1ecd9')),
      ...SHOPS([[.07, .27], [.38, .6], [.72, .92]], [.02, .31])] })] }] },

  { no: '16', ways: [62070386], h: 7.6, wall: '#e7e5e3', roof: '#8e3c30', awnings: [{ u: [.3, .94], v: .4, depth: 1.1, c: '#4f7f5c' }], faces: [
    { a: [-41.9, 57.6], b: [-48.8, 49.6], parts: [photo(RS + 'Hlavné nám. 16', [644, 750], [[35, 245], [447, 95], [458, 697], [12, 635]])] },
    { a: [-48.8, 49.6], b: [-51.2, 50], parts: [photo(RS + 'Hlavné nám. 16', [644, 750], [[447, 95], [578, 125], [603, 690], [458, 697]])] }] },

  { no: '17', ways: [88096035], h: 6.8, wall: '#d9cfca', roof: '#4b3a34', faces: [{ a: [-51.2, 50], b: [-58.1, 41.2], parts: [
    photo(RS + 'Hlavné nám. 17 a 16', [1000, 653], [[112, 262], [405, 248], [405, 505], [112, 500]])] }] },

  { no: '16b', ways: [88096030], h: 10, wall: '#e8d89c', roof: '#4b3a34', balconies: [{ u: [.3, .66], v: .47 }], faces: [{ a: [-58.1, 41.2], b: [-64.7, 32.7], parts: [
    photo(RS + 'Hlavné nám. 17 a 16', [1000, 653], [[405, 143], [757, 113], [757, 510], [408, 505]])] }] },

  { no: '18', ways: [88096032, 88096039], h: 10.6, wall: '#d9c7a4', roof: '#6a3a30', dormers: { n: 8, wall: '#d9c7a4', roof: '#5a3a30' }, faces: [{ a: [-64.7, 32.7], b: [-78.6, 17.3], parts: [
    photo(RS + 'Hlavné nám. 18', [1000, 666], [[216, 198], [771, 200], [771, 497], [216, 497]], { paint: [{ u: [0, 1], v: [0, .15], c: '#8f7f6b' }] })] }] },

  { no: '19', ways: [20277760], h: 11, wall: '#e2d2a4', roof: '#a64e3c', faces: [{ a: [-78.6, 17.3], b: [-99.6, -7.4], parts: [
    photo('Rimaszombat, épület a főtér túloldalán', [1000, 750], [[86, 222], [975, 218], [975, 540], [86, 545]], { crown: [[300, 221], [300, 185], [440, 141], [590, 138], [735, 185], [737, 219]] })] }] },

  { no: '20', ways: [1272842247], h: 10.2, wall: '#e6b77a', roof: '#a45a3c', rise: 2, balconies: [{ u: [.73, .97], v: .47 }], awnings: [{ u: [.05, 1], v: .32, depth: 2.2, c: '#efeee8' }], faces: [{ a: [-84.7, -24.3], b: [-76.8, -30.2], parts: [
    photo(RS + 'Meš. dom - Hlavné nám. 20', [1000, 750], [[283, 75], [737, 140], [752, 715], [255, 730]])] }] },

  { no: '23', ways: [62070963], h: 8.2, wall: '#d3e3ba', roof: '#b35539', faces: [{ a: [-76.8, -30.2], b: [-68.3, -36.3], parts: [
    photo(RS + 'Hlavné nám. 23', [500, 750], [[48, 207], [457, 171], [463, 566], [40, 563]], { width: 960 })] }] },

  { no: '26', ways: [88088545], h: 8.8, wall: '#efd7c0', roof: '#b4503a', faces: [{ a: [-68.3, -36.3], b: [-59.6, -42.8], parts: [
    photo(RS + 'Hlavné nám. 23 a 25', [1000, 652], [[498, 130], [862, 135], [868, 478], [502, 480]], { width: 1920 })] }] },

  { no: '28', ways: [88088547], h: 10, wall: '#e0bd7a', roof: '#9e563c', balconies: [{ u: [.57, .9], v: .45 }], faces: [{ a: [-50.9, -49.1], b: [-42.2, -56.5], parts: [
    photo(RS + 'Dom meštiansky - Hlavné nám. 28', [1000, 750], [[232, 22], [845, 145], [855, 705], [197, 750]])] }] },

  { no: '29', ways: [88088548], h: 9, wall: '#efc4ac', roof: '#8e4a36', balconies: [{ u: [.27, .42], v: .54 }], faces: [{ a: [-42.2, -56.5], b: [-23.1, -72.8], parts: [
    photo(RS + 'Hlavné nám. 29', [1000, 641], [[165, 258], [786, 108], [805, 505], [160, 520]])] }] }
];
