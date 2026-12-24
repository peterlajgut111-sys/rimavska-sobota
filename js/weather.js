// Real weather for Rimavská Sobota (Open-Meteo) and the real position of the sun.
import * as THREE from '../vendor/three.module.min.js';
import { CENTER } from './data.js';

const URL_ = `https://api.open-meteo.com/v1/forecast?latitude=${CENTER.lat}&longitude=${CENTER.lon}` +
  '&current=temperature_2m,weather_code,cloud_cover,precipitation,snowfall,snow_depth,wind_speed_10m,wind_direction_10m&timezone=Europe%2FBratislava';

export function sunElevation(date, lat = CENTER.lat, lon = CENTER.lon) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5;               // days since J2000
  const g = (357.529 + .98560028 * d) * rad;
  const q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad;
  const e = 23.439 * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = (gmst * 15 + lon) * rad - ra;
  const el = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat * rad) - Math.sin(lat * rad) * Math.cos(ha));
  return { el: el / rad, az };
}

function describe(code) {
  if (code === 0) return ['Jasno', '☀️'];
  if (code <= 2) return ['Polojasno', '⛅'];
  if (code === 3) return ['Zamračené', '☁️'];
  if (code <= 48) return ['Hmla', '🌫️'];
  if (code <= 57) return ['Mrholenie', '🌦️'];
  if (code <= 67) return ['Dážď', '🌧️'];
  if (code <= 77) return ['Sneží', '🌨️'];
  if (code <= 82) return ['Prehánky', '🌧️'];
  if (code <= 86) return ['Snehové prehánky', '🌨️'];
  return ['Búrka', '⛈️'];
}

export class Weather {
  constructor(scene, renderer, world, ui) {
    this.scene = scene; this.world = world; this.ui = ui;
    this.now = null;
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.hemi = new THREE.HemisphereLight(0xbfd6ff, 0x93866c, 1.4);
    // headlights at night (always in the scene so shaders are not rebuilt)
    this.lamp = new THREE.PointLight(0xffdfae, 0, 30, 1.4);
    scene.add(this.sun, this.hemi, this.lamp);
    scene.fog = new THREE.Fog(0xaaccee, 90, 520);
    scene.background = new THREE.Color(0xaaccee);
    this.makeParticles();
    this.timer = 0;
    const q = new URLSearchParams(location.search);
    this.forced = q.has('wx') ? { weather_code: +q.get('wx'), temperature_2m: +(q.get('temp') ?? -2), cloud_cover: 90, snowfall: 0, precipitation: 1, snow_depth: 0, wind_speed_10m: 8, wind_direction_10m: 270 } : null;
    this.clock = q.has('time') ? new Date(q.get('time')) : null;
  }

  async refresh() {
    if (this.forced) return this.apply(this.forced);
    try {
      const r = await fetch(URL_, { cache: 'no-store' });
      const j = await r.json();
      this.apply(j.current);
    } catch {
      if (!this.now) this.ui.weather('☁️', 'Počasie nedostupné');
    }
  }

  apply(cur) {
    this.now = cur;
    const code = cur.weather_code;
    const [text, icon] = describe(code);
    this.ui.weather(icon, `${Math.round(cur.temperature_2m)} °C · ${text}`);
    this.snowing = (code >= 71 && code <= 77) || code === 85 || code === 86;
    this.raining = !this.snowing && ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95);
    this.fog = code === 45 || code === 48;
    this.cloud = (cur.cloud_cover ?? 50) / 100;
    this.wind = (cur.wind_speed_10m || 0) / 3.6;
    this.windDir = (cur.wind_direction_10m || 0) * Math.PI / 180;
    // snow on the ground when it is really lying there, or it is snowing in the frost
    this.world.setSnow((cur.snow_depth || 0) >= .01 || (this.snowing && cur.temperature_2m < 1));
    this.light();
  }

  light() {
    const s = sunElevation(this.clock || new Date());
    this.elev = s.el;
    const day = THREE.MathUtils.smoothstep(s.el, -6, 8);
    const dusk = Math.max(0, 1 - Math.abs(s.el - 2) / 9);
    const grey = Math.min(1, (this.cloud || 0) * .9 + (this.raining || this.snowing ? .3 : 0) + (this.fog ? .6 : 0));
    const sky = new THREE.Color(0x0b1124).lerp(new THREE.Color(0x8fc0f0), day);
    sky.lerp(new THREE.Color(0xf0a368), dusk * (1 - grey * .8) * .7);
    sky.lerp(new THREE.Color(0x0e1116).lerp(new THREE.Color(0xb6bdc4), day), grey);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    this.scene.fog.near = this.fog ? 8 : this.snowing || this.raining ? 45 : 110;
    this.scene.fog.far = this.fog ? 150 : this.snowing ? 330 : this.raining ? 420 : 560;
    const el = Math.max(12, s.el) * Math.PI / 180;
    this.sun.position.set(Math.sin(s.az) * Math.cos(el), Math.sin(el), -Math.cos(s.az) * Math.cos(el));
    this.sun.intensity = .2 + day * (2.9 - grey * 2);
    this.sun.color.setHex(day < .4 ? 0x8fa6d8 : dusk > .4 ? 0xffc08a : 0xfff3e2);
    this.hemi.intensity = 1.7 + day * (.8 + grey * .8);
    this.hemi.color.setHex(day < .4 ? 0x91a6da : 0xcfe0ff);
    this.night = 1 - day;
    this.world.overcast = grey;
    this.world.setNight(Math.max(this.night, grey * .25 * (s.el < 8 ? 1 : 0)));
  }

  makeParticles() {
    const N = 1500, pos = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i += 3) { pos[i] = (Math.random() - .5) * 46; pos[i + 1] = Math.random() * 20; pos[i + 2] = (Math.random() - .5) * 46; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(8, 8, 6, 0, 7); x.fill();
    this.drops = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: .12, transparent: true, depthWrite: false, opacity: .9 }));
    this.drops.frustumCulled = false; this.drops.visible = false;
    this.scene.add(this.drops);
  }

  update(dt, camera) {
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 600; this.refresh(); }
    this.lightTimer = (this.lightTimer || 0) - dt;
    if (this.lightTimer <= 0 && this.now) { this.lightTimer = 30; this.light(); }
    const on = this.snowing || this.raining;
    this.drops.visible = on;
    if (!on) return;
    const m = this.drops.material;
    m.size = this.snowing ? .13 : .07;
    m.color.setHex(this.snowing ? 0xffffff : 0x9fc4e8);
    const a = this.drops.geometry.attributes.position, p = a.array;
    const fall = this.snowing ? 1.5 : 14, wx = -Math.sin(this.windDir) * this.wind, wz = Math.cos(this.windDir) * this.wind;
    this.t = (this.t || 0) + dt;
    for (let i = 0; i < p.length; i += 3) {
      p[i] += (wx + (this.snowing ? Math.sin(this.t * 1.7 + i) * .5 : 0)) * dt;
      p[i + 2] += wz * dt; p[i + 1] -= fall * dt;
      if (p[i + 1] < 0) p[i + 1] += 20;
      if (p[i] > 23) p[i] -= 46; else if (p[i] < -23) p[i] += 46;
      if (p[i + 2] > 23) p[i + 2] -= 46; else if (p[i + 2] < -23) p[i + 2] += 46;
    }
    a.needsUpdate = true;
    this.drops.position.set(camera.position.x, camera.position.y - 8, camera.position.z);
  }
}
