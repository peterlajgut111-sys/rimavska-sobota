// Loads the real photos from Wikimedia Commons and hangs them on the walls.
import * as THREE from '../vendor/three.module.min.js';
import { FACADES, planFace, paintShapes, toImage } from './facades.js';

const API = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=';
const MAX = 896;                       // longest side of a wall texture, to stay light on a phone
const plain = h => (h || '').replace(/<[^>]*>/g, '').replace(/^Original uploader was /, '').replace(/\s+/g, ' ').trim();

export const allParts = () => FACADES.flatMap(b => b.faces.flatMap(f => f.parts));

// asks Commons where each photo lives and who took it
export async function findPhotos(parts = allParts()) {
  const out = new Map(), widths = new Map();
  for (const p of parts) (widths.get(p.width) || widths.set(p.width, new Set()).get(p.width)).add(p.photo);
  for (const [width, names] of widths) {
    const titles = [...names].map(n => 'File:' + n);
    const res = await fetch(API + width + '&titles=' + encodeURIComponent(titles.join('|')));
    if (!res.ok) throw new Error('Commons ' + res.status);
    const pages = Object.values((await res.json()).query.pages);
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) { console.warn('photo missing on Commons:', page.title); continue; }
      out.set(page.title.slice(5).normalize('NFC') + '|' + width, {
        url: info.thumburl || info.url, page: info.descriptionurl, title: page.title.slice(5),
        by: plain(info.extmetadata?.Artist?.value) || 'neznámy autor', license: plain(info.extmetadata?.LicenseShortName?.value)
      });
    }
  }
  return out;
}
export const photoKey = p => p.photo.normalize('NFC') + '|' + p.width;

const images = new Map();
export function loadImage(url) {
  if (!images.has(url)) images.set(url, new Promise((done, fail) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => done(img);
    img.onerror = () => { images.delete(url); fail(new Error('photo did not load')); };
    img.src = url;
  }));
  return images.get(url);
}

// the piece of the photo one wall needs, with parked cars and trees painted over
export function cutOut(img, mesh) {
  const [x0, y0, x1, y1] = mesh.crop;
  const sw = (x1 - x0) * img.width, sh = (y1 - y0) * img.height, k = Math.min(1, MAX / Math.max(sw, sh));
  const cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.round(sw * k)); cv.height = Math.max(2, Math.round(sh * k));
  const g = cv.getContext('2d', { willReadFrequently: !!mesh.part.sample });
  g.drawImage(img, x0 * img.width, y0 * img.height, sw, sh, 0, 0, cv.width, cv.height);
  let sampled = '#999';
  if (mesh.part.sample) {
    const [fx, fy] = toImage(mesh.part, mesh.part.sample);
    const d = g.getImageData(Math.round((fx - x0) / (x1 - x0) * cv.width) - 2, Math.round((fy - y0) / (y1 - y0) * cv.height) - 2, 5, 5).data;
    const avg = o => { let t = 0; for (let i = o; i < d.length; i += 4) t += d[i]; return Math.round(t / 25); };
    sampled = `rgb(${avg(0)},${avg(1)},${avg(2)})`;
  }
  for (const shape of paintShapes(mesh)) {
    g.fillStyle = shape.c === 'sample' ? sampled : shape.c;
    g.beginPath();
    shape.pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * cv.width, y * cv.height));
    g.closePath(); g.fill();
  }
  return cv;
}

// Builds one textured sheet per photo, just in front of the wall it shows.
export async function hangPhotos(group, sites, terrain, onCredit) {
  const info = await findPhotos(allParts().filter(p => sites.some(s => s.spec.faces.some(f => f.parts.includes(p)))));
  const materials = [], queue = [];
  for (const site of sites) for (const face of site.spec.faces) for (const mesh of planFace(face)) queue.push({ site, face, mesh });
  const credited = new Set();
  const hang = async ({ site, face, mesh }) => {
    const found = info.get(photoKey(mesh.part));
    if (!found) return;
    const tex = new THREE.CanvasTexture(cutOut(await loadImage(found.url), mesh));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    // the photos carry their own sunlight and shadows, so they are not lit a second time
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    materials.push(mat);
    const [ax, az] = face.a, [bx, bz] = face.b, L = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / L, nz = (bx - ax) / L, off = site.offset.get(face);
    const ground = u => terrain.surface(ax + (bx - ax) * u + nx * off, az + (bz - az) * u + nz * off);
    const pos = [], uv = [];
    for (const p of mesh.verts) {
      const u = Math.min(1, Math.max(0, p.u));
      const y = p.v <= 1 ? ground(u) + p.v * (site.top - ground(u)) : site.top + (p.v - 1) * (site.top - ground(.5));
      pos.push(ax + (bx - ax) * p.u + nx * off, y, az + (bz - az) * p.u + nz * off);
      uv.push(p.s, p.t);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(mesh.tris); geo.computeBoundingSphere();
    group.add(new THREE.Mesh(geo, mat));
    if (!credited.has(found.title)) { credited.add(found.title); onCredit(found); }
  };
  const worker = async () => { while (queue.length) await hang(queue.shift()).catch(e => console.warn(e.message)); };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return materials;
}
