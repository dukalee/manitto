'use strict';
/* 뽑기 머신: 캔버스 물리(캡슐) + DOM 머신 본체 + 효과음/진동. 의존성 없음. */
const _r = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const _vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch { } };
const COLS = ['#ff5a8a', '#2ee6b6', '#3d7bff', '#ff9a2e', '#6c3bff'];
const INK = '#1b1340', CREAM = '#fffdf2';

/* ---------- 효과음 (WebAudio 합성, 파일 없음) ---------- */
const sfx = (() => {
  let ctx = null, muted = false;
  try { muted = sessionStorage.getItem('manitto:mute') === '1'; } catch { }
  const unlock = () => { if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { } } if (ctx && ctx.state === 'suspended') ctx.resume(); return ctx; };
  const tone = (f0, f1, dur, type = 'sine', vol = .15, delay = 0) => {
    if (muted) return; const c = unlock(); if (!c) return; const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .02);
  };
  const noise = (dur, vol = .2, hp = 1500, delay = 0) => {
    if (muted) return; const c = unlock(); if (!c) return; const t = c.currentTime + delay;
    const b = c.createBuffer(1, Math.max(1, c.sampleRate * dur | 0), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = c.createGain(); g.gain.value = vol; s.connect(f).connect(g).connect(c.destination); s.start(t);
  };
  return {
    get muted() { return muted; },
    toggle() { muted = !muted; try { sessionStorage.setItem('manitto:mute', muted ? '1' : '0'); } catch { } if (!muted) unlock(); return muted; },
    unlock,
    tick() { noise(.03, .22, 2600); tone(1000, 520, .04, 'square', .04); },
    clunk() { tone(170, 45, .28, 'sine', .4); noise(.09, .14, 300); },
    drop() { tone(520, 110, .2, 'triangle', .18); },
    bounce(v = 1) { tone(260 + 120 * v, 70, .12, 'triangle', .16 * v); },
    crack() { noise(.12, .28, 800); tone(230, 90, .1, 'square', .09); },
    pop() { tone(280, 950, .14, 'sine', .3); noise(.22, .25, 1200); },
    chime() { [660, 880, 1100, 1320].forEach((f, i) => tone(f, f, .55, 'sine', .13, i * .09)); },
    scratch() { noise(.05, .09, 3200); },
    rattle() { for (let i = 0; i < 7; i++) noise(.05, .14, 1800, i * .06); },
    coin() { tone(988, 988, .08, 'square', .08); tone(1319, 1319, .3, 'square', .08, .08); },
    smash() { noise(.16, .42, 900); tone(240, 60, .16, 'square', .12); [3100, 4200, 5200].forEach((f, i) => tone(f, f * .8, .12, 'triangle', .05, .03 + i * .035)); }, // 유리 깨지는 소리
    boom() { tone(130, 28, .7, 'sawtooth', .5); noise(.6, .5, 150); tone(70, 25, .9, 'sine', .45); },
    zap() { tone(2000, 180, .2, 'sawtooth', .16); noise(.18, .32, 2500); tone(90, 40, .3, 'square', .14, .05); },
    sizzle() { noise(.09, .12, 3800); },
    whoosh() { noise(.16, .2, 380); tone(95, 55, .16, 'sawtooth', .05); },
    fuse(p = 0) { tone(900 + 900 * p, 900 + 900 * p, .05, 'square', .06); },
    shot() { noise(.07, .55, 1200); tone(1100, 90, .09, 'square', .14); tone(180, 50, .12, 'sine', .3); },
  };
})();

/* ---------- 캡슐 물리 시뮬레이션 ---------- */
class Sim {
  constructor(cv, R = 150) {
    this.R = R; this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = cv.height = R * 2 * this.dpr; this.g = cv.getContext('2d'); this.g.scale(this.dpr, this.dpr);
    this.hide = false; this.caps = []; this.r = 22; this.stirLv = 0; this.stirDir = 1; this.shakeOn = false; this.gx = 0; this.gy = 1; this.seq = 0;
  }
  radius(n) { return n <= 10 ? 22 : n <= 16 ? 19 : n <= 24 ? 16 : 14; }
  sync(names, stagger) {
    const list = names.slice(0, 40), set = new Set(list);
    this.caps = this.caps.filter(c => set.has(c.name) || c.kin);
    const have = new Set(this.caps.map(c => c.name)); this.r = this.radius(list.length);
    let k = 0;
    list.forEach(n => {
      if (have.has(n)) return;
      this.caps.push({ name: n, x: this.R + (_r() - .5) * 110, y: this.r + 10, vx: (_r() - .5) * 160, vy: 0, a: _r() * 6.28, w: (_r() - .5) * 8, r: this.r, col: _r() * 5 | 0, wait: stagger ? k * .09 : 0 });
      k++;
    });
  }
  hit(x, y) { for (let i = this.caps.length - 1; i >= 0; i--) { const c = this.caps[i]; if (c.wait > 0 || c.kin) continue; if (Math.hypot(c.x - x, c.y - y) <= c.r + 6) return c; } return null; }
  pull(forName) { // 돔 안의 캡슐 하나가 자기 색 그대로 아래 구멍으로 빠진다(forName 이 있으면 그 이름의 캡슐 — 추첨에서 당첨자를 먼저 정해 둔 경우)
    return new Promise(res => {
      const cs = this.caps.filter(c => !c.kin && !(c.wait > 0)); if (!cs.length) return res(null);
      const k = (forName && cs.find(c => c.name === forName)) || cs[_r() * cs.length | 0]; k.kin = true; k.done = res;
    });
  }
  step(dt) {
    const R = this.R, caps = this.caps, sub = 3, h = dt / sub;
    for (let s = 0; s < sub; s++) {
      if (this.shakeOn) { if (s === 0) { const a = _r() * 6.28; this.gx = Math.cos(a) * 1.5; this.gy = _r() * 1.5 - .6; } } else { this.gx = 0; this.gy = 1; }
      for (const c of caps) {
        if (c.wait > 0) { c.wait -= h; continue; } if (c.kin) continue;
        if (c.drag) { const k = Math.min(1, h * 22), nx = c.x + (c.tx - c.x) * k, ny = c.y + (c.ty - c.y) * k; c.vx = (nx - c.x) / h; c.vy = (ny - c.y) / h; c.x = nx; c.y = ny; c.a += c.vx * h / c.r * .5; continue; } // 손가락으로 잡은 캡슐
        c.vx += this.gx * 1100 * h; c.vy += this.gy * 1100 * h;
        if (this.stirLv > 0) {
          const dx = c.x - R, dy = c.y - R, d = Math.hypot(dx, dy) || 1, L = this.stirLv, D = this.stirDir;
          c.vx += (-dy / d) * D * L * 1500 * h + (_r() - .5) * L * 4200 * h;
          c.vy += (dx / d) * D * L * 1500 * h - L * _r() * 3400 * h * (dy > 20 ? 1 : .15);
        }
        const dr = Math.pow(.992, h * 60); c.vx *= dr; c.vy *= dr; c.w *= Math.pow(.985, h * 60);
        { const sp = Math.hypot(c.vx, c.vy); if (sp > 1700) { c.vx *= 1700 / sp; c.vy *= 1700 / sp; } } c.x += c.vx * h; c.y += c.vy * h; c.a += c.w * h; c.r += (this.r - c.r) * Math.min(1, h * 10);
      }
      for (let it = 0; it < 3; it++) {
        for (let i = 0; i < caps.length; i++) {
          const a = caps[i]; if (a.wait > 0 || a.kin) continue;
          for (let j = i + 1; j < caps.length; j++) {
            const b = caps[j]; if (b.wait > 0 || b.kin) continue;
            const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
            if (d < m && d > .001) {
              const nx = dx / d, ny = dy / d, ov = (m - d) / 2;
              a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
              const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
              if (rv < 0) { const j2 = -1.3 * rv / 2; a.vx -= j2 * nx; a.vy -= j2 * ny; b.vx += j2 * nx; b.vy += j2 * ny; const tv = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx; a.w += tv * .012; b.w += tv * .012; }
            }
          }
        }
        for (const c of caps) {
          if (c.wait > 0 || c.kin) continue;
          const lo = c.r + 4, hi = 2 * R - c.r - 4; // 사각 통 벽
          if (c.x < lo) { c.x = lo; if (c.vx < 0) { c.vx *= -.45; c.w += c.vy / c.r * .15; } }
          else if (c.x > hi) { c.x = hi; if (c.vx > 0) { c.vx *= -.45; c.w -= c.vy / c.r * .15; } }
          if (c.y < lo) { c.y = lo; if (c.vy < 0) c.vy *= -.45; }
          else if (c.y > hi) { c.y = hi; if (c.vy > 0) { c.vy *= -.45; c.vx *= .96; c.w += c.vx / c.r * .25; } }
        }
      }
    }
    for (const c of caps.slice()) { // 구멍으로 빨려 나가는 캡슐
      if (!c.kin) continue;
      const tx = R, ty = 2 * R - c.r + 6, k = Math.min(1, dt * 6);
      c.x += (tx - c.x) * k; c.y += (ty - c.y) * k; c.a += dt * 7;
      if (Math.hypot(tx - c.x, ty - c.y) < 5) { this.caps.splice(this.caps.indexOf(c), 1); c.done && c.done({ col: c.col, name: c.name }); }
    }
  }
  draw() {
    const g = this.g, R = this.R; g.clearRect(0, 0, R * 2, R * 2);
    for (const c of this.caps) if (!(c.wait > 0)) this.cap(g, c);
  }
  cap(g, c) {
    const r = c.r;
    g.save(); g.translate(c.x, c.y); g.rotate(c.a);
    g.beginPath(); g.arc(0, 0, r, Math.PI, 0); g.closePath(); g.fillStyle = COLS[c.col]; g.fill();
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI); g.closePath(); g.fillStyle = CREAM; g.fill();
    g.lineWidth = 3; g.strokeStyle = INK; g.beginPath(); g.arc(0, 0, r - 1.5, 0, 6.2832); g.stroke();
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke(); g.restore();
    g.save(); g.translate(c.x, c.y); g.fillStyle = 'rgba(255,255,255,.65)'; g.beginPath(); g.ellipse(-r * .42, -r * .52, r * .2, r * .11, -.6, 0, 6.2832); g.fill();
    if (this.hide) { g.restore(); return; }
    const t = c.name.length > 3 ? c.name.slice(0, 3) : c.name; g.rotate(Math.sin(c.a) * .25);
    g.font = `${Math.round(r * .56)}px Jua, sans-serif`; const w = g.measureText(t).width + 9, hh = r * .72;
    g.fillStyle = CREAM; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath();
    if (g.roundRect) g.roundRect(-w / 2, -hh / 2, w, hh, hh / 2.4); else g.rect(-w / 2, -hh / 2, w, hh);
    g.fill(); g.stroke(); g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 1); g.restore();
  }
}

/* ---------- 머신 본체 ---------- */
const MW = 340, MH = 650;
class Gacha {
  constructor(host, names = [], opts = {}) {
    this.host = host; this.max = opts.max || 1.15; this.hf = opts.hf; this.dead = false; this.ready = false; this.busy = false;
    this.angle = 0; this.prog = 0; this.tickAcc = 0; this._cb = null;
    host.innerHTML = `<div class="mfit"><div class="mach">
      <div class="m-shadow"></div><div class="m-lid"></div><div class="m-wall l"></div><div class="m-wall r"></div>      <div class="m-dome"><canvas></canvas><div class="m-glass"></div></div>
      <div class="m-body">
        <div class="m-sign">GACHA</div>
        <div class="m-leds">${'<i></i>'.repeat(9)}</div>
        <div class="m-knobwrap" role="button" aria-label="손잡이 돌리기" tabindex="0">
          <svg viewBox="0 0 120 120"><circle class="ring-bg" cx="60" cy="60" r="55"/><circle class="ring" cx="60" cy="60" r="55" pathLength="100"/></svg>
          <div class="m-knob"><b></b></div><div class="m-hint">돌려요! ↻</div></div>
        <div class="m-lcd"><small>참가</small><b>0</b></div>
        <div class="m-coin"><span></span></div>
        <div class="m-hole"></div>
      </div>
      <div class="m-foot l"></div><div class="m-foot r"></div></div></div>`;
    this.fitEl = host.firstElementChild; this.mach = this.fitEl.firstElementChild;
    this.q = s => this.mach.querySelector(s);
    this.sim = new Sim(this.q('canvas')); this.knob = this.q('.m-knob'); this.wrap = this.q('.m-knobwrap'); this.ring = this.q('.ring');
    this.sim.hide = !!opts.hideNames; this.sim.sync(names, true); this.setCount(opts.count ?? names.length);
    this._fit = () => this.fit(); addEventListener('resize', this._fit); this.fit();
    this._l = t => this.loop(t); this.raf = requestAnimationFrame(this._l);
    this.play = false; this.bindKnob(); this.bindDrag();
    this.q('.m-dome').addEventListener('click', () => { if (!this.busy && !this.ready && !this._dragged) this.rattle(); });
  }
  fit() {
    const par = this.host.parentElement || this.host; let pw = par.clientWidth || MW; if (par.id === 'wrow' && getComputedStyle(par).flexDirection === 'row') pw -= 396; /* 옆 채팅창 자리 */ pw = Math.max(200, pw); const wide = innerWidth >= 900, small = innerWidth < 600;
    const s = Math.max(.45, Math.min(pw / MW, innerHeight * (this.hf || (wide ? .88 : small ? .52 : innerHeight < 520 ? .86 : .66)) / MH, small ? Math.min(this.max, .85) : this.max)); // 모바일은 머신을 작게
    this.mach.style.transform = `scale(${s})`; this.fitEl.style.width = MW * s + 'px'; this.fitEl.style.height = MH * s + 'px'; if (this.onFit) this.onFit();
  }
  loop(t) {
    if (this.dead) return; const dt = Math.min(.033, (t - (this.last || t)) / 1000); this.last = t;
    if (!document.hidden) { this.sim.step(dt); this.sim.draw(); }
    this.raf = requestAnimationFrame(this._l);
  }
  setNames(names) { this.sim.sync(names, false); this.setCount(names.length); }
  hideNames(on) { this.sim.hide = on; }
  setCount(n) { this.q('.m-lcd b').textContent = n; }
  leds(mode) { this.q('.m-leds').dataset.m = mode || ''; }
  stir(v, dir) { this.sim.stirLv = v; if (dir) this.sim.stirDir = dir; }
  shake(on) { this.sim.shakeOn = on; this.q('.m-dome').classList.toggle('jolt', on); this.mach.classList.toggle('jolt', on); }
  rattle() { this.shake(true); sfx.rattle(); _vib(40); setTimeout(() => this.shake(false), 650); }
  rot(deg) { this.angle += deg; this.knob.style.transform = `rotate(${this.angle}deg)`; this.tickAcc += Math.abs(deg); while (this.tickAcc >= 30) { this.tickAcc -= 30; sfx.tick(); _vib(6); } }
  setProg(p) { this.prog = p; this.ring.style.strokeDashoffset = 100 - Math.min(100, p / 3.4); }
  autoTurn(deg = 360, ms = 900) {
    return new Promise(res => {
      this.busy = true; const t0 = performance.now(), a0 = this.angle, ease = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
      this.stir(.9, 1); let last = 0;
      const f = t => { const x = Math.min(1, (t - t0) / ms), a = a0 + deg * ease(x); this.rot(a - this.angle); this.setProg(x * 340); last = a;
        if (x < 1 && !this.dead) requestAnimationFrame(f); else { this.stir(0); this.busy = false; res(); } };
      requestAnimationFrame(f);
    });
  }
  enableKnob(cb) { this._cb = cb; this.ready = true; this.setProg(0); this.wrap.classList.remove('play'); this.wrap.classList.add('ready'); this.leds('ready'); }
  setPlay(on) { this.play = !!on; this.wrap.classList.toggle('play', this.play && !this.ready); } // 대기 중에는 손잡이를 돌리며 놀 수 있다(뽑기는 배정 후에만)
  lap() { this.stir(0); this.setProg(0); sfx.clunk(); _vib([20, 30]); this.leds('fast'); setTimeout(() => { if (!this.dead && !this.ready) this.leds(''); }, 700); if (this.onLap) this.onLap(); } // 대기 중 한 바퀴 — onLap 이 있으면 캡슐 배출
  bindDrag() { // 통 안의 캡슐을 손가락으로 잡아 끌고 던진다
    const cv = this.q('canvas'); let c = null, moved = 0;
    const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (this.sim.R * 2 / r.width), (e.clientY - r.top) * (this.sim.R * 2 / r.height)]; };
    const lim = (v, r) => Math.max(r + 4, Math.min(this.sim.R * 2 - r - 4, v));
    cv.addEventListener('pointerdown', e => { if (this.busy) return; const [x, y] = pos(e), k = this.sim.hit(x, y); if (!k) return; c = k; moved = 0; k.drag = true; k.tx = x; k.ty = y; k.vx = k.vy = 0; try { cv.setPointerCapture(e.pointerId); } catch { } sfx.unlock(); sfx.tick(); e.preventDefault(); });
    cv.addEventListener('pointermove', e => { if (!c) return; const [x, y] = pos(e); c.tx = lim(x, c.r); c.ty = lim(y, c.r); moved++; });
    const up = () => { if (!c) return; c.drag = false; const sp = Math.hypot(c.vx, c.vy); if (sp > 1500) { c.vx *= 1500 / sp; c.vy *= 1500 / sp; } if (moved > 2) { this._dragged = true; setTimeout(() => this._dragged = false, 60); sfx.bounce(Math.min(1, sp / 900)); _vib(8); } c = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  disableKnob() { this.ready = false; this.wrap.classList.remove('ready'); }
  async complete() {
    this.disableKnob(); this.busy = true; this.stir(0); this.setProg(340); sfx.clunk(); _vib([30, 40, 60]); this.leds('fast');
    try { await this._cb(); } finally { this.busy = false; }
  }
  bindKnob() {
    const w = this.wrap; let d = null;
    const down = e => { if ((!this.ready && !this.play) || this.busy) return; sfx.unlock(); try { w.setPointerCapture(e.pointerId); } catch { }
      const r = w.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      d = { cx, cy, last: Math.atan2(e.clientY - cy, e.clientX - cx), moved: 0 }; w.classList.add('grab'); };
    const move = e => { if (!d) return; const a = Math.atan2(e.clientY - d.cy, e.clientX - d.cx); let x = a - d.last; if (x > Math.PI) x -= 6.2832; if (x < -Math.PI) x += 6.2832; d.last = a;
      const deg = x * 57.2958; d.moved += Math.abs(deg); this.rot(deg); this.setProg(this.prog + Math.abs(deg)); this.stir(Math.min(1, .35 + Math.abs(deg) / 8), deg >= 0 ? 1 : -1);
      if (this.prog >= 340) { d = null; w.classList.remove('grab'); this.stir(0); if (this.ready) this.complete(); else this.lap(); } }; // 한 바퀴를 채우면 up 이 실행되지 않으므로 여기서 휘젓기를 멈춘다(안 그러면 캡슐이 계속 날아다닌다)
    const up = () => { if (!d) return; const tap = d.moved < 8; d = null; w.classList.remove('grab'); this.stir(0);
      if (tap) this.autoTurn(360, 900).then(() => this.ready ? this.complete() : this.lap()); else this.setProg(0); };
    w.addEventListener('pointerdown', down); w.addEventListener('pointermove', move); w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
    w.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && (this.ready || this.play) && !this.busy) { e.preventDefault(); this.autoTurn(360, 900).then(() => this.ready ? this.complete() : this.lap()); } });
  }
  async dispense(forName) { // 캡슐 한 개가 구멍 → 배출구 → 바닥으로. 캡슐 DOM 요소 반환
    const info = await this.sim.pull(forName); if (!info || this.dead) return null;
    sfx.clunk(); _vib(30);
    const cap = document.createElement('div'); cap.className = 'm-dcap c' + info.col; cap.innerHTML = '<i></i>'; this.mach.appendChild(cap);
    const K = (y, r, o, e) => ({ transform: `translateY(${y}px) rotate(${r}deg)`, offset: o, easing: e || 'linear', opacity: 1 });
    const anim = cap.animate([{ transform: 'translateY(0) scale(.5)', opacity: 0, offset: 0 }, { transform: 'translateY(6px) scale(1)', opacity: 1, offset: .08, easing: 'ease-in' },
      K(62, 130, .42, 'ease-out'), K(36, 190, .6, 'ease-in'), K(62, 250, .76, 'ease-out'), K(50, 290, .88, 'ease-in'), K(62, 320, 1)], { duration: 1200, fill: 'forwards' });
    setTimeout(() => sfx.drop(), 120); [500, 720, 910].forEach((t, i) => setTimeout(() => { sfx.bounce(1 - i * .3); _vib(8); }, t));
    await anim.finished; this.setCount(Math.max(0, +this.q('.m-lcd b').textContent - 1)); info.el = cap; return info;
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); removeEventListener('resize', this._fit); }
}
