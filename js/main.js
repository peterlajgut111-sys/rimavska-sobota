import * as THREE from '../vendor/three.module.min.js';
import { loadOSM, Terrain, Ortho } from './data.js';
import { Town } from './features.js';
import { World } from './world.js';
import { Actors } from './actors.js';
import { Weather } from './weather.js';
import { Input, Sound, ui } from './input.js';
import { MapView } from './map.js';
import { setupPhotoMode } from './photomode.js';

const $ = id => document.getElementById(id);
const status = t => { $('status').textContent = t; };
const tick = () => new Promise(r => setTimeout(r, 30));

async function boot() {
  const terrain = new Terrain(), ortho = new Ortho();
  const [osm] = await Promise.all([loadOSM(status), terrain.load(status)]);
  await ortho.init(status);
  status('Staviam Rimavskú Sobotu…'); await tick();
  const town = new Town(osm, terrain);

  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, 1.75);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, .3, 9000);
  const resize = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = innerWidth < innerHeight ? 74 : 60;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize();

  const world = new World(scene, town, ortho);
  const actors = new Actors(scene, town, ui);
  const weather = new Weather(scene, renderer, world, ui);
  const input = new Input(canvas);
  const sound = new Sound();
  ui.sound = sound;
  const map = new MapView(town, actors, ui);
  actors.spawn();

  status('Kreslím prvé ulice…'); await tick();
  await weather.refresh(); weather.timer = 600;
  // make sure the streets around the start exist before the curtain opens
  const start = performance.now();
  while (performance.now() - start < 9000) {
    world.update(actors.p.x, actors.p.z);
    await new Promise(r => setTimeout(r, 60));
    if (!world.pending.size && world.live.size >= 25) break;
  }

  $('sources').textContent = [ortho.ok ? 'letecké snímky áno' : 'letecké snímky nedostupné', terrain.real ? 'terén áno' : 'terén nedostupný'].join(' · ');
  status('Pripravené');
  $('play').hidden = false;
  $('play').addEventListener('click', () => {
    sound.unlock();
    $('loading').classList.add('gone');
    document.documentElement.requestFullscreen?.().catch(() => {});
  });
  $('showPhotos').addEventListener('click', () => {
    $('photoList').replaceChildren(...world.credits.map(c => {
      const li = document.createElement('li'), a = document.createElement('a');
      a.href = c.page; a.target = '_blank'; a.rel = 'noopener'; a.textContent = c.title;
      li.append(a, ` — ${c.by}, ${c.license}`);
      return li;
    }));
    $('photos').hidden = false;
  });
  $('closePhotos').addEventListener('click', () => { $('photos').hidden = true; });
  setupPhotoMode(renderer, scene, camera, ui);
  $('mute').addEventListener('click', () => { sound.on = !sound.on; $('mute').textContent = sound.on ? '🔊' : '🔇'; });
  addEventListener('pointerdown', () => sound.ctx && sound.ctx.resume());

  let last = performance.now(), hud = 0, frames = 0, spent = 0, lastLabel = '';
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000);
    spent += now - last; frames++; last = now;
    if (document.hidden || map.isOpen) { sound.engine(false, 0); return; }
    const inp = input.read();
    actors.night = weather.night > .6;
    actors.update(dt, inp, camera);
    input.setDriving(!!actors.ride);
    if (inp.horn) sound.beep([392, 494], .5);
    world.update(actors.p.x, actors.p.z);
    actors.populate(actors.p.x, actors.p.z);
    weather.update(dt, camera);
    const yaw = actors.ride ? actors.ride.yaw : actors.p.yaw, reach = actors.ride ? 5 : 1;
    weather.lamp.position.set(actors.p.x + Math.sin(yaw) * reach, actors.p.y + (actors.ride ? 1.6 : 3), actors.p.z + Math.cos(yaw) * reach);
    weather.lamp.intensity = (weather.night || 0) * (actors.ride ? 60 : 22);
    sound.engine(actors.ride?.kind === 'car', actors.p.speed);
    renderer.render(scene, camera);

    hud -= dt;
    if (hud <= 0) {
      hud = .12;
      map.update(actors.cam.yaw);
      const a = actors.actionLabel(), el = $('action');
      const label = a ? a.icon + a.text : '';
      if (label !== lastLabel) {
        lastLabel = label;
        el.hidden = !a;
        if (a) { el.querySelector('b').textContent = a.icon; el.querySelector('span').textContent = a.text; }
      }
      const [street, near] = map.where();
      $('street').textContent = street; $('near').textContent = near || '';
      $('speed').textContent = actors.ride ? Math.round(actors.p.speed * 3.6) + ' km/h' : '';
      $('brake').querySelector('span').textContent = actors.ride && actors.ride.v <= .3 ? 'Cúvať' : 'Brzda';
    }
    // keep it smooth: lower the resolution a little if the phone falls behind
    if (frames >= 90) {
      const ms = spent / frames; frames = 0; spent = 0;
      if (ms > 24 && ratio > 1.1) { ratio -= .15; resize(); }
      else if (ms < 17.5 && ratio < Math.min(devicePixelRatio, 1.75)) { ratio += .1; resize(); }
    }
  }
  requestAnimationFrame(frame);
  window.__sim = { town, actors, world, weather, map, camera, renderer, scene };
}

boot().catch(e => {
  console.error(e);
  status('Chyba: ' + e.message);
  $('retry').hidden = false;
});
$('retry').addEventListener('click', () => location.reload());
