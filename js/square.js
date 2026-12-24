// Hlavné námestie as seen in photos: granite paving with light stone bands, rows of pollarded
// trees on the lawns, spruces by the Catholic church, lamp posts and the fountain.
import { inPoly, area, segDist } from './features.js';

export const SQUARE = [[-16, -67], [22, -25], [51, 10], [50, 22], [-5, 68], [-17, 74], [-84, -5], [-91, -10], [-71, -24], [-49, -41], [-27, -58]];
export const inSquare = (x, z) => inPoly(x, z, SQUARE);

// the light bands run along and across the long side of the square
export const PAVING = { angle: Math.atan2(.76, .65), spacing: 8.5, band: .5, base: '#8d8985', light: '#bfb9ad' };

// spruces on the south side of the church front, big leafy trees on the north side
export const SPRUCES = [[-27, 10], [-22, 7], [-29, 17]];
export const BROADLEAVES = [[-38, -17], [-33, -24], [-42, -24]];

// trees along the middle of a lawn, `step` metres apart
export function rowAlong(p, step) {
  let best = 0, ux = 1, uz = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
    const d = Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]);
    if (d > best) { best = d; ux = (p[j][0] - p[i][0]) / d; uz = (p[j][1] - p[i][1]) / d; }
  }
  // middle of the lawn: the middle of its extent along and across that direction
  const along = p.map(([x, z]) => x * ux + z * uz), across = p.map(([x, z]) => z * ux - x * uz);
  const mid = v => (Math.min(...v) + Math.max(...v)) / 2, m = mid(along), c = mid(across);
  const n = Math.max(1, Math.floor((Math.max(...along) - Math.min(...along)) / step));
  const row = [];
  for (let k = 0; k < n; k++) {
    const t = m + (k - (n - 1) / 2) * step, x = t * ux - c * uz, z = t * uz + c * ux;
    if (inPoly(x, z, p)) row.push([x, z]);
  }
  return row;
}

// lamp posts a few metres inside the edge of the paving
export function squareLamps(every = 19, inset = 3.5) {
  const turn = Math.sign(area(SQUARE)), out = [];
  for (let i = 0; i < SQUARE.length; i++) {
    const a = SQUARE[i], b = SQUARE[(i + 1) % SQUARE.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = every / 2; d < L; d += every) {
      let nx = -(b[1] - a[1]) / L * turn, nz = (b[0] - a[0]) / L * turn;
      let x = a[0] + (b[0] - a[0]) * d / L + nx * inset, z = a[1] + (b[1] - a[1]) * d / L + nz * inset;
      if (!inSquare(x, z)) { x -= 2 * nx * inset; z -= 2 * nz * inset; }
      if (inSquare(x, z)) out.push([x, z]);
    }
  }
  return out;
}

// inside the square, or on the roads that run round it
export function nearSquare(x, z, margin = 4) {
  if (inSquare(x, z)) return true;
  return SQUARE.some((a, i) => segDist(x, z, a, SQUARE[(i + 1) % SQUARE.length])[0] < margin);
}

// centre lines of the light stone bands: two perpendicular families across the whole square
export function bandLines() {
  const c = Math.cos(PAVING.angle), s = Math.sin(PAVING.angle), out = [];
  const U = SQUARE.map(([x, z]) => x * c + z * s), V = SQUARE.map(([x, z]) => z * c - x * s);
  const u0 = Math.min(...U), u1 = Math.max(...U), v0 = Math.min(...V), v1 = Math.max(...V), step = PAVING.spacing;
  const at = (u, v) => [u * c - v * s, u * s + v * c];
  for (let v = v0 + step / 2; v < v1 + step / 2; v += step) out.push([at(u0, v), at(u1, v)]);
  for (let u = u0 + step / 2; u < u1 + step / 2; u += step) out.push([at(u, v0), at(u, v1)]);
  return out;
}

// unit normal of a road on the square's edge, pointing away from the paving (towards the houses)
export function houseSide(a, b) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
  const inward = inSquare((a[0] + b[0]) / 2 + nx * 3, (a[1] + b[1]) / 2 + nz * 3);
  return inward ? [-nx, -nz] : [nx, nz];
}
