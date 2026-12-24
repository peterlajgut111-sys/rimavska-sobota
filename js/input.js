// Touch controls (and keyboard for computers), on-screen messages and sound.
const $ = id => document.getElementById(id);

export class Input {
  constructor(surface) {
    this.keys = new Set();
    this.held = { gas: false, brake: false, hand: false, left: false, right: false };
    this.stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
    this.look = new Map(); this.lx = 0; this.ly = 0;
    this.pressed = new Set();
    this.driving = false;

    const stick = $('stick'), knob = $('knob');
    surface.addEventListener('pointerdown', e => {
      e.preventDefault();
      surface.setPointerCapture(e.pointerId);
      if (!this.driving && this.stick.id === null && e.clientX < innerWidth * .45 && e.clientY > innerHeight * .35) {
        Object.assign(this.stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
        stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on');
        knob.style.transform = 'translate(-50%,-50%)';
      } else this.look.set(e.pointerId, [e.clientX, e.clientY]);
    });
    surface.addEventListener('pointermove', e => {
      if (e.pointerId === this.stick.id) {
        let dx = (e.clientX - this.stick.x0) / 52, dy = (e.clientY - this.stick.y0) / 52;
        const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        this.stick.x = dx; this.stick.y = dy;
        knob.style.transform = `translate(calc(-50% + ${dx * 44}px), calc(-50% + ${dy * 44}px))`;
      } else if (this.look.has(e.pointerId)) {
        const p = this.look.get(e.pointerId);
        this.lx += e.clientX - p[0]; this.ly += e.clientY - p[1];
        p[0] = e.clientX; p[1] = e.clientY;
      }
    });
    const end = e => {
      if (e.pointerId === this.stick.id) this.releaseStick();
      this.look.delete(e.pointerId);
    };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);

    for (const [id, name] of [['gas', 'gas'], ['brake', 'brake'], ['hand', 'hand'], ['left', 'left'], ['right', 'right']]) {
      const el = $(id);
      const set = v => e => { e.preventDefault(); this.held[name] = v; el.classList.toggle('down', v); };
      el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); set(true)(e); });
      el.addEventListener('pointerup', set(false));
      el.addEventListener('pointercancel', set(false));
      el.addEventListener('lostpointercapture', set(false));
    }
    for (const id of ['action', 'jump', 'horn']) $(id).addEventListener('pointerdown', e => { e.preventDefault(); this.pressed.add(id); });

    addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Enter') this.pressed.add('action');
      if (e.code === 'Space') this.pressed.add('jump');
      if (e.code === 'KeyH') this.pressed.add('horn');
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    const reset = () => { this.keys.clear(); for (const k in this.held) this.held[k] = false; this.releaseStick(); this.look.clear(); };
    addEventListener('blur', reset);
    addEventListener('orientationchange', reset);
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  }

  releaseStick() {
    this.stick.id = null; this.stick.x = this.stick.y = 0;
    $('stick').classList.remove('on'); $('stick').removeAttribute('style');
    $('knob').removeAttribute('style');
  }

  setDriving(v) {
    if (v === this.driving) return;
    this.driving = v;
    this.releaseStick();
    for (const k in this.held) { this.held[k] = false; $(k).classList.remove('down'); }
    document.body.classList.toggle('driving', v);
  }

  read() {
    const k = c => this.keys.has(c);
    const kx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const ky = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0);
    const run = k('ShiftLeft') || k('ShiftRight') ? 1 : .7;
    const out = {
      jx: this.stick.x || kx * run, jy: this.stick.y || ky * run,
      steer: kx || (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0),
      gas: this.held.gas || ky < 0, brake: this.held.brake || ky > 0,
      hand: this.held.hand || (this.driving && k('Space')),
      lookX: this.lx, lookY: this.ly,
      action: this.pressed.has('action'), jump: !this.driving && this.pressed.has('jump'), horn: this.pressed.has('horn')
    };
    this.lx = this.ly = 0;
    this.pressed.clear();
    return out;
  }
}

export class Sound {
  constructor() { this.ctx = null; this.on = true; }
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    this.gain = this.ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(this.ctx.destination);
    this.filter = this.ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 420; this.filter.connect(this.gain);
    this.osc = this.ctx.createOscillator(); this.osc.type = 'sawtooth'; this.osc.frequency.value = 45; this.osc.connect(this.filter); this.osc.start();
  }
  engine(active, speed) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const gear = speed < 9 ? speed / 9 : speed < 18 ? (speed - 6) / 12 : (speed - 12) / 22;
    this.osc.frequency.setTargetAtTime(42 + gear * 85, t, .08);
    this.filter.frequency.setTargetAtTime(350 + speed * 18, t, .1);
    this.gain.gain.setTargetAtTime(active && this.on ? .045 + Math.min(.05, speed * .002) : 0, t, .15);
  }
  beep(freqs, len, vol = .12, type = 'square') {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    for (const f of freqs) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + len);
    }
  }
}

export const ui = {
  toast(text) {
    const el = $('toast');
    el.textContent = text; el.classList.add('show');
    clearTimeout(this.tt); this.tt = setTimeout(() => el.classList.remove('show'), 2600);
  },
  weather(icon, text) { $('wx').textContent = icon + ' ' + text; },
  crash(v) {
    this.sound?.beep([70, 55], .25, Math.min(.2, v * .01), 'sawtooth');
    navigator.vibrate?.(40);
  }
};
