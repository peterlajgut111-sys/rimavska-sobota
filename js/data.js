// Downloads the real town: map (OpenStreetMap), hills (terrain tiles), aerial photo (GKÚ Bratislava).
// Everything is fetched by the player's own browser and cached in IndexedDB.

export const CENTER = { lat: 48.3835, lon: 20.0180 };          // Hlavné námestie
export const BBOX = { s: 48.332, w: 19.975, n: 48.405, e: 20.055 }; // town + Kurinec
const MLAT = 111132;
const MLON = 111320 * Math.cos(CENTER.lat * Math.PI / 180);

export const toXZ = (lat, lon) => [(lon - CENTER.lon) * MLON, -(lat - CENTER.lat) * MLAT];
export const toLL = (x, z) => [CENTER.lat - z / MLAT, CENTER.lon + x / MLON];

const [minX, maxZ] = toXZ(BBOX.s, BBOX.w);
const [maxX, minZ] = toXZ(BBOX.n, BBOX.e);
export const BOUNDS = { minX, maxX, minZ, maxZ };

/* ---------- tiny IndexedDB cache ---------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('rs-sim', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function cacheGet(key) {
  try {
    const db = await idb();
    return await new Promise(res => {
      const q = db.transaction('kv').objectStore('kv').get(key);
      q.onsuccess = () => res(q.result); q.onerror = () => res(undefined);
    });
  } catch { return undefined; }
}
export async function cachePut(key, val) {
  try {
    const db = await idb();
    db.transaction('kv', 'readwrite').objectStore('kv').put(val, key);
  } catch { /* private mode: just skip */ }
}

/* ---------- map ---------- */
const OVERPASS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

function query() {
  const b = `${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e}`;
  return `[out:json][timeout:120][bbox:${b}];(
way[building];relation[building];
way[highway];way[waterway];way[natural~"^(water|wood|scrub|tree_row)$"];
relation[natural=water];relation[landuse=forest];relation[natural=wood];
way[landuse];way[leisure];way[attraction];way[railway=rail];way[amenity];way[tourism];way[historic];
node[natural=tree];node[amenity];node[shop];node[tourism];node[historic];node[office];
node[highway=bus_stop];node[railway=station];
);out body geom qt;`;
}

export async function loadOSM(status) {
  const fixture = new URLSearchParams(location.search).get('fixture');
  if (fixture) return (await fetch('fixtures/' + fixture.replace(/\W/g, '') + '.json')).json();

  const cached = await cacheGet('osm-v1');
  const fresh = cached && Date.now() - cached.t < 14 * 864e5;
  if (fresh) return cached.data;

  let lastError;
  // the free map servers are often busy, so go round them three times
  for (let attempt = 0; attempt < OVERPASS.length * 3; attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length];
    if (attempt && attempt % OVERPASS.length === 0) {
      status('Mapové servery sú vyťažené, skúšam znova…');
      await new Promise(res => setTimeout(res, 5000 * attempt / OVERPASS.length));
    }
    let timer;
    try {
      status('Sťahujem mapu mesta…');
      const ctl = new AbortController();
      timer = setTimeout(() => ctl.abort(), 45000); // no answer at all: move on
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query() }), signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      timer = setTimeout(() => ctl.abort(), 150000); // answering: allow a slow phone to finish
      const reader = r.body.getReader();
      const parts = []; let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value); got += value.length;
        status(`Sťahujem mapu mesta… ${(got / 1048576).toFixed(1)} MB`);
      }
      const data = JSON.parse(await new Blob(parts).text());
      if (!data.elements || data.elements.length < 100) throw new Error('neúplná mapa');
      cachePut('osm-v1', { t: Date.now(), data });
      return data;
    } catch (e) { lastError = e; }
    finally { clearTimeout(timer); }
  }
  if (cached) return cached.data;
  throw new Error('Mapu sa nepodarilo stiahnuť (' + (lastError && lastError.message) + ')');
}

/* ---------- hills ---------- */
const CELL = 12;
export class Terrain {
  constructor() {
    this.nx = Math.ceil((maxX - minX) / CELL) + 2;
    this.nz = Math.ceil((maxZ - minZ) / CELL) + 2;
    this.h = new Float32Array(this.nx * this.nz);
    this.base = 208;
    this.real = false;
  }

  async load(status) {
    status('Načítavam reálny terén…');
    const key = 'dem-v1';
    const c = await cacheGet(key);
    if (c && c.length === this.h.length) { this.h = c; this.real = true; return; }
    if (new URLSearchParams(location.search).get('fixture')) { this.synthetic(); return; }
    try {
      const Z = 13, n = 2 ** Z;
      const tx = lon => (lon + 180) / 360 * n;
      const ty = lat => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; };
      const x0 = Math.floor(tx(BBOX.w) - .05), x1 = Math.floor(tx(BBOX.e) + .05);
      const y0 = Math.floor(ty(BBOX.n) - .05), y1 = Math.floor(ty(BBOX.s) + .05);
      const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const jobs = [];
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push((async () => {
        const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`);
        if (!r.ok) throw new Error('terén ' + r.status);
        const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        g.drawImage(bmp, (x - x0) * 256, (y - y0) * 256);
      })());
      await Promise.all(jobs);
      const px = g.getImageData(0, 0, W, H).data;
      const elev = (i, j) => {
        i = Math.max(0, Math.min(W - 1, i)); j = Math.max(0, Math.min(H - 1, j));
        const k = (j * W + i) * 4;
        return px[k] * 256 + px[k + 1] + px[k + 2] / 256 - 32768;
      };
      for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
        const [lat, lon] = toLL(minX + i * CELL, minZ + j * CELL);
        const u = (tx(lon) - x0) * 256 - .5, v = (ty(lat) - y0) * 256 - .5;
        const a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b;
        this.h[j * this.nx + i] =
          (elev(a, b) * (1 - fu) + elev(a + 1, b) * fu) * (1 - fv) +
          (elev(a, b + 1) * (1 - fu) + elev(a + 1, b + 1) * fu) * fv;
      }
      this.smooth();
      this.base = this.raw(0, 0);
      for (let i = 0; i < this.h.length; i++) this.h[i] -= this.base;
      this.real = true;
      cachePut(key, this.h);
    } catch (e) {
      console.warn('terrain', e);
      this.h.fill(0);
    }
  }

  synthetic() {
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = minX + i * CELL, z = minZ + j * CELL;
      const d = Math.max(0, Math.hypot(x, z) - 350);
      this.h[j * this.nx + i] = Math.sin(x / 260) * Math.sin(z / 310) * Math.min(25, d / 20);
    }
  }

  smooth() {
    const s = this.h.slice(), nx = this.nx;
    for (let j = 1; j < this.nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      this.h[k] = (s[k] * 4 + (s[k - 1] + s[k + 1] + s[k - nx] + s[k + nx]) * 2 +
        s[k - nx - 1] + s[k - nx + 1] + s[k + nx - 1] + s[k + nx + 1]) / 16;
    }
  }

  raw(x, z) {
    let u = (x - minX) / CELL, v = (z - minZ) / CELL;
    u = Math.max(0, Math.min(this.nx - 1.001, u)); v = Math.max(0, Math.min(this.nz - 1.001, v));
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * this.nx + i, h = this.h, nx = this.nx;
    return (h[k] * (1 - fu) + h[k + 1] * fu) * (1 - fv) + (h[k + nx] * (1 - fu) + h[k + nx + 1] * fu) * fv;
  }

  // the exact height of the rendered ground mesh (10 m triangles)
  surface(x, z) {
    const gx = Math.floor(x / 10), gz = Math.floor(z / 10), fx = x / 10 - gx, fz = z / 10 - gz;
    const h10 = this.raw(gx * 10 + 10, gz * 10), h01 = this.raw(gx * 10, gz * 10 + 10);
    if (fx + fz < 1) { const h00 = this.raw(gx * 10, gz * 10); return h00 + (h10 - h00) * fx + (h01 - h00) * fz; }
    const h11 = this.raw(gx * 10 + 10, gz * 10 + 10);
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  // lower every grid point for which `test(x,z)` returns a target height (river beds, lake)
  carve(x0, z0, x1, z1, test) {
    const i0 = Math.max(0, Math.floor((x0 - minX) / CELL)), i1 = Math.min(this.nx - 1, Math.ceil((x1 - minX) / CELL));
    const j0 = Math.max(0, Math.floor((z0 - minZ) / CELL)), j1 = Math.min(this.nz - 1, Math.ceil((z1 - minZ) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const t = test(minX + i * CELL, minZ + j * CELL);
      if (t !== null && t < this.h[j * this.nx + i]) this.h[j * this.nx + i] = t;
    }
  }
}

/* ---------- aerial photo (Ortofotomozaika SR © GKÚ Bratislava, CC BY 4.0) ---------- */
const WMS = 'https://zbgisws.skgeodesy.sk/zbgis_ortofoto_wms/service.svc/get';
export class Ortho {
  constructor() { this.layers = null; this.ok = false; this.fails = 0; }

  async init(status) {
    if (new URLSearchParams(location.search).get('fixture')) return;
    status('Pripájam letecké snímky…');
    try {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(`${WMS}?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.1.1`, { signal: ctl.signal });
      const xml = new DOMParser().parseFromString(await r.text(), 'text/xml');
      const names = [...xml.querySelectorAll('Layer > Name')].map(n => n.textContent.trim());
      if (!names.length) throw new Error('no layers');
      this.layers = names.join(',');
      const test = await this.image(-60, -60, 60, 60, 64);
      this.ok = !!test;
    } catch (e) { console.warn('ortho', e); }
  }

  url(x0, z0, x1, z1, px) {
    const [latN, lonW] = toLL(x0, z0), [latS, lonE] = toLL(x1, z1);
    return `${WMS}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${encodeURIComponent(this.layers)}&STYLES=&SRS=EPSG:4326&BBOX=${lonW},${latS},${lonE},${latN}&WIDTH=${px}&HEIGHT=${px}&FORMAT=image/jpeg`;
  }

  async image(x0, z0, x1, z1, px) {
    if (!this.layers || this.fails > 8) return null;
    try {
      const url = this.url(x0, z0, x1, z1, px);
      let blob = await cacheGet(url);
      if (!blob) {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
        const r = await fetch(url, { signal: ctl.signal });
        clearTimeout(t);
        if (!r.ok || !String(r.headers.get('content-type')).startsWith('image')) throw new Error('bad tile');
        blob = await r.blob();
        cachePut(url, blob);
      }
      const bmp = await createImageBitmap(blob);
      this.fails = 0;
      return bmp;
    } catch { this.fails++; return null; }
  }
}
