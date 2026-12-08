'use strict';
/* 대기실 놀이 — 손잡이로 뽑은 캡슐을 꾹 눌러 열면 무기가 나온다.
   무기(망치·총·화염방사기·폭탄)를 들고 화면을 누르면 각자 다른 방식으로 유리가 깨지고 그을린다. 우클릭으로 무기를 넣는다. 부서진 자국은 '화면 복구'를 누르거나 대기실을 떠날 때까지 남는다.
   레이어: 캡슐(DOM, z50) < 균열 캔버스(z65) < 효과 캔버스(z66) < 무기 커서(z80) < 도구 막대(z85). 캔버스는 pointer-events:none. */
const BOMB_SVG = '<svg viewBox="0 0 100 110" width="100%" height="100%"><defs><radialGradient id="bB" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#6a7080"/><stop offset=".45" stop-color="#262a35"/><stop offset="1" stop-color="#0b0c11"/></radialGradient><linearGradient id="bC" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a93a3"/><stop offset=".5" stop-color="#e4e8ee"/><stop offset="1" stop-color="#6b7487"/></linearGradient></defs><circle cx="50" cy="66" r="38" fill="url(#bB)" stroke="#1b1340" stroke-width="3.5"/><ellipse cx="36" cy="48" rx="11" ry="7" transform="rotate(-35 36 48)" fill="#fff" opacity=".55"/><rect x="36" y="20" width="28" height="15" rx="3" fill="url(#bC)" stroke="#1b1340" stroke-width="3"/><path d="M50 20 Q50 8 64 6 Q74 5 78 12" fill="none" stroke="#1b1340" stroke-width="7" stroke-linecap="round"/><path d="M50 20 Q50 8 64 6 Q74 5 78 12" fill="none" stroke="#c9a46a" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="5 3"/><g><path d="M78 12 l8 -8 M78 12 l9 4 M78 12 l1 -11 M78 12 l-6 -8" stroke="#ffb020" stroke-width="3" stroke-linecap="round"/><circle cx="78" cy="12" r="4.5" fill="#fff6a8"/></g></svg>';
const WEAPONS = [
  { id: 'hammer', icon: '🔨', name: '망치', tip: '눌러서 내려쳐요' },
  { id: 'gun', icon: '🔫', name: '총', tip: '조준하고 누르면 발사, 누르고 있으면 연사' },
  { id: 'flame', icon: '🔥', name: '화염방사기', tip: '조준하고 누르고 있으면 불을 뿜어요' },
  { id: 'bomb', icon: '💣', name: '폭탄', tip: '던질 곳을 누르세요 — 번쩍이다 펑!' },
];
class SmashPlay {
  constructor(opts = {}) {
    this.onEquip = opts.onEquip || (() => { }); this.R = 20; this.balls = []; this.fx = []; this.bombs = []; this.weapon = null; this.lastType = 'mouse'; this.fireAcc = 0; this.softAcc = 0; this.crackAcc = 0; this.dead = false; this.dmg = false; this.last = 0; this.burn = null;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mk = z => { const c = document.createElement('canvas'); c.className = 'smash-cv'; c.style.zIndex = z; document.body.appendChild(c); return c; };
    this.cd = mk(65); this.cx = mk(66); this.gd = this.cd.getContext('2d'); this.gx = this.cx.getContext('2d'); this.size(true);
    this.vm = new ViewModel(); this.xh = document.createElement('div'); this.xh.className = 'xh'; this.xh.hidden = true; this.xh.innerHTML = '<i></i><i></i><i></i><i></i><i></i>'; document.body.appendChild(this.xh);
    this.ui = document.createElement('div'); this.ui.className = 'smash-ui'; this.ui.hidden = true; document.body.appendChild(this.ui);
    this._rs = () => this.size(false); this._mv = e => this.move(e); this._dn = e => this.down(e); this._up = () => { this.burn = null; this.firing = false; }; this._cm = e => this.ctx(e);
    addEventListener('resize', this._rs); addEventListener('pointermove', this._mv); addEventListener('pointerdown', this._dn, true); addEventListener('pointerup', this._up); addEventListener('pointercancel', this._up); addEventListener('contextmenu', this._cm);
    this.raf = requestAnimationFrame(t => this.loop(t));
  }
  size(first) {
    this.W = innerWidth; this.H = innerHeight; this.vs = Math.max(.7, Math.min(1.7, this.H / 640)); // 화면 높이에 맞춘 무기 배율
    let keep = null;
    if (!first && this.dmg) { keep = document.createElement('canvas'); keep.width = this.cd.width; keep.height = this.cd.height; keep.getContext('2d').drawImage(this.cd, 0, 0); }
    for (const c of [this.cd, this.cx]) { c.width = this.W * this.dpr; c.height = this.H * this.dpr; c.style.width = this.W + 'px'; c.style.height = this.H + 'px'; }
    this.gd.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.gx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (keep) { this.gd.save(); this.gd.setTransform(1, 0, 0, 1, 0, 0); this.gd.drawImage(keep, 0, 0); this.gd.restore(); }
  }
  floor() { return this.H - 40; }
  F() { return rnd(10000) / 10000; }
  /* ---------- 캡슐(눌러서 열기 / 끌어서 옮기기) ---------- */
  addBall(info, rect) {
    const r = this.R, el = document.createElement('div'); el.className = 'hball'; el.style.setProperty('--c', COLS[(info.col || 0) % 5]);
    el.style.width = el.style.height = r * 2 + 'px'; const nm = String(info.name || ''); el.innerHTML = `<i></i><b>${esc(nm.length > 3 ? nm.slice(0, 3) : nm)}</b><s></s>`; document.body.appendChild(el);
    const b = { x: rect ? rect.left + rect.width / 2 : this.W / 2, y: rect ? rect.top + rect.height / 2 : this.H - 80, vx: (rnd(200) - 100) * .6, vy: 0, a: 0, r, el, drag: false, S: [], col: (info.col || 0) % 5, gx: 0, gy: 0, down: null };
    this.balls.push(b); if (this.balls.length > 6) this.balls.shift().el.remove();
    el.addEventListener('pointerdown', e => { // 꾹 누르고 있으면 열리고(진행 링), 움직이면 끌어서 던진다
      b.drag = true; b.down = { x: e.clientX, y: e.clientY, t: performance.now() }; b.S = [{ t: performance.now(), x: e.clientX, y: e.clientY }]; b.vx = b.vy = 0; b.gx = e.clientX - b.x; b.gy = e.clientY - b.y; try { el.setPointerCapture(e.pointerId); } catch { }
      el.classList.add('grab', 'holding'); el.style.setProperty('--p', '0deg'); b.hold = performance.now(); b.tk = 0; sfx.unlock(); this.holdLoop(b); e.preventDefault(); e.stopPropagation();
    });
    el.addEventListener('pointermove', e => {
      if (!b.drag) return; b.x = e.clientX - b.gx; b.y = e.clientY - b.gy; b.S.push({ t: performance.now(), x: e.clientX, y: e.clientY }); if (b.S.length > 8) b.S.shift();
      if (b.hold && b.down && Math.hypot(e.clientX - b.down.x, e.clientY - b.down.y) > 12) this.cancelHold(b); // 움직이면 열지 않고 끌기로
    });
    const up = () => {
      if (!b.drag) return; b.drag = false; this.cancelHold(b); el.classList.remove('grab');
      const now = performance.now(), L = b.S[b.S.length - 1]; let F = b.S[0]; for (const s of b.S) if (now - s.t < 110) { F = s; break; }
      const dt = Math.max(16, L.t - F.t) / 1000; let vx = (L.x - F.x) / dt, vy = (L.y - F.y) / dt; const sp = Math.hypot(vx, vy); if (now - L.t > 120 || sp < 80) vx = vy = 0; else if (sp > 2200) { vx *= 2200 / sp; vy *= 2200 / sp; } b.vx = vx; b.vy = vy;
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); this.paintBall(b); return b;
  }
  cancelHold(b) { b.hold = 0; b.el.classList.remove('holding'); }
  holdLoop(b) { // 0.7초 꾹 누르면 캡슐이 열린다
    const HOLD = 700, f = () => {
      if (this.dead || !b.hold || !b.drag) return; const t = (performance.now() - b.hold) / HOLD; b.el.style.setProperty('--p', Math.min(360, t * 360) + 'deg');
      const tk = Math.floor(t * 3); if (tk > b.tk && tk < 3) { b.tk = tk; sfx.tick(); try { navigator.vibrate && navigator.vibrate(8); } catch { } }
      if (t >= 1) { b.hold = 0; b.drag = false; this.open(b); return; } requestAnimationFrame(f);
    }; requestAnimationFrame(f);
  }
  paintBall(b) { b.el.style.transform = `translate3d(${b.x - b.r}px,${b.y - b.r}px,0) rotate(${b.a}rad)`; }
  open(b) { // 캡슐이 반으로 갈라지며 무기가 나온다
    const i = this.balls.indexOf(b); if (i >= 0) this.balls.splice(i, 1); b.el.remove(); const x = b.x, y = b.y, r = b.r, col = COLS[b.col];
    const half = (top, dx, rot) => { const d = document.createElement('div'); d.className = 'hhalf'; d.style.cssText = `left:${x - r}px;top:${y - (top ? r : 0)}px;width:${r * 2}px;height:${r}px;background:${top ? col : CREAM};border-radius:${top ? `${r}px ${r}px 0 0` : `0 0 ${r}px ${r}px`}`; document.body.appendChild(d);
      d.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${top ? -90 : -50}px) rotate(${rot}deg)`, opacity: 1, offset: .5 }, { transform: `translate(${dx * 1.4}px,${top ? 140 : 160}px) rotate(${rot * 2}deg)`, opacity: 0 }], { duration: 750, easing: 'ease-out' }).onfinish = () => d.remove(); };
    half(true, -34, -50); half(false, 30, 40); sfx.pop(); try { navigator.vibrate && navigator.vibrate([20, 20, 40]); } catch { }
    try { confetti(x, y, null, 40); rings(x, y); } catch { }
    const pool = WEAPONS.filter(w => w.id !== this.lastWeapon), pick = pool[rnd(pool.length)]; this.lastWeapon = pick.id; // 직전에 나온 무기는 연달아 나오지 않는다
    this.equip(pick);
  }
  /* ---------- 무기 ---------- */
  moveXh() { this.xh.style.transform = `translate3d(${this.px}px,${this.py}px,0)`; }
  equip(w) {
    this.weapon = w; this.burn = null; this.firing = false; this.vm.setWeapon(w.id); document.body.classList.add('fps'); this.xh.hidden = false; this.px = this.px ?? this.W / 2; this.py = this.py ?? this.H / 3; this.moveXh();
    document.body.style.touchAction = 'none'; this.paintUi(); this.onEquip(w);
  }
  unequip() { this.weapon = null; this.burn = null; this.firing = false; this.vm.hide(); document.body.style.touchAction = ''; document.body.classList.remove('fps'); this.xh.hidden = true; this.paintUi(); }
  paintUi() {
    const w = this.weapon; this.ui.hidden = !w && !this.dmg; this.ui.classList.toggle('solo', !w); // 무기가 없을 땐 버튼 하나만 — 좌우 여백을 똑같이
    this.ui.innerHTML = (w ? `<span class="su-w">${w.icon} <b>${w.name}</b> <small>${w.tip} · 우클릭: 넣기</small></span><button type="button" id="su-put">넣기</button>` : '') + (this.dmg ? '<button type="button" id="su-fix">🩹 화면 복구</button>' : '');
    const put = this.ui.querySelector('#su-put'), fix = this.ui.querySelector('#su-fix'); if (put) put.onclick = () => { sfx.tick(); this.unequip(); }; if (fix) fix.onclick = () => this.repair();
  }
  repair() { // 화면 복구: 균열이 반짝이며 사라진다
    sfx.chime(); const c = this.cd; c.animate([{ opacity: 1, filter: 'brightness(1)' }, { opacity: .9, filter: 'brightness(2.2)', offset: .4 }, { opacity: 0, filter: 'brightness(3)' }], { duration: 520 }).onfinish = () => { this.gd.save(); this.gd.setTransform(1, 0, 0, 1, 0, 0); this.gd.clearRect(0, 0, c.width, c.height); this.gd.restore(); };
    setTimeout(() => { if (!this.dead) { this.gd.save(); this.gd.setTransform(1, 0, 0, 1, 0, 0); this.gd.clearRect(0, 0, c.width, c.height); this.gd.restore(); } }, 540); this.dmg = false; this.paintUi();
  }
  move(e) {
    this.px = e.clientX; this.py = e.clientY; this.lastType = e.pointerType || this.lastType; this.moveXh();
    if (this.burn && this.weapon && this.weapon.id === 'flame') this.burnTo(e.clientX, e.clientY);
  }
  ctx(e) { // 우클릭: 무기를 넣는다(터치의 길게 누르기로 생기는 메뉴는 무시)
    if (!this.weapon) return; e.preventDefault(); if (this.lastType !== 'mouse') return; this.unequip(); sfx.tick();
  }
  attackable(t) { return !(t && t.closest && t.closest('.m-knobwrap,button,input,a,.hball,.smash-ui,.modal,.snd')); }
  down(e) {
    this.lastType = e.pointerType || this.lastType; if (e.button === 2 || !this.weapon || !this.attackable(e.target)) return; sfx.unlock(); this.px = e.clientX; this.py = e.clientY; const x = e.clientX, y = e.clientY, id = this.weapon.id;
    if (id === 'flame') { this.burn = { x, y, n: 0 }; this.softAcc = this.crackAcc = this.whoosh = 0; this.burnTo(x + .1, y); return; }
    this.xh.classList.add('kick'); setTimeout(() => this.xh.classList.remove('kick'), 90);
    if (id === 'gun') { this.firing = true; this.fireAcc = 0; this.fire(x, y); return; }
    if (id === 'bomb') return this.throwBomb(x, y);
    if (this.swinging) return; this.swinging = true; setTimeout(() => { this.swinging = false; }, 720); this.swing(x, y);
  }
  swing(x, y) { // 1인칭: 망치를 들어 올렸다가 조준한 지점으로 내리찍는다(머리가 3D 로 목표점에 닿는 순간 충격)
    this.vm.swing(x, y, () => { if (!this.dead && this.weapon && this.weapon.id === 'hammer') this.slam(x, y); });
  }
  slam(x, y) { // 망치: 훨씬 크게 — 넓게 산산조각 나며 유리 덩어리가 사방으로 튀고 화면이 크게 흔들린다
    this.crack(x, y, 12, 330, 4.6); for (let k = 0; k < 3; k++) { const a = this.F() * 6.2832, d = 70 + this.F() * 120; this.crack(x + Math.cos(a) * d, y + Math.sin(a) * d, 7, 120 + this.F() * 70, 3); }
    this.dust(x, y, 46, 'shard'); this.dust(x, y, 18, 'chunk'); this.dust(x, y, 10, 'smoke'); [[240, 9, .36], [140, 6, .28]].forEach(([mx, w, l]) => this.fx.push({ k: 'ring', x, y, r: 8, max: mx, life: l, t: 0, w }));
    this.fx.push({ k: 'flash', life: .14, t: 0, a: .35 }); sfx.smash(); sfx.clunk(); this.shake(17); this.markDmg(); try { navigator.vibrate && navigator.vibrate([30, 20, 40]); } catch { }
  }
  fire(x, y) { // 총: 총구에서 조준한 방향으로 발사 → 탄착점에 총알 구멍(깨짐 없음). 연사하면 구멍이 쌓인다
    const mz = this.vm.muzzle(), ej = this.vm.eject(); if (!mz) return; const [mx, my] = mz.s, j = this.firing ? 12 : 1.5, sx = x + (this.F() - .5) * j, sy = y + (this.F() - .5) * j, ang = Math.atan2(sy - my, sx - mx), [ex, ey] = ej ? ej.s : [mx, my];
    this.xh.classList.add('kick'); setTimeout(() => this.xh.classList.remove('kick'), 70); this.hole(sx, sy); this.dust(sx, sy, 4, 'spark'); this.dust(sx, sy, 1, 'smoke'); // 총알자국만 남긴다(깨짐 없음)
    this.fx.push({ k: 'tracer', x0: mx, y0: my, x1: sx, y1: sy, life: .08, t: 0 }); this.fx.push({ k: 'muzzle', x: mx, y: my, ang, life: .07, t: 0 });
    this.fx.push({ k: 'casing', x: ex, y: ey, vx: 80 + this.F() * 160, vy: -(220 + this.F() * 220), a: 0, w: (this.F() - .5) * 40, s: 1, life: .9, t: 0 }); // 탄피
    sfx.shot(); this.shake(1.6); this.vm.kickBack(1); this.markDmg(); try { navigator.vibrate && navigator.vibrate(8); } catch { }
  }
  hole(x, y) { // 총알자국: 까맣게 뚫린 구멍 + 금속성 테두리 + 튄 파편 흔적 + 그을음. 유리가 깨지는 균열은 만들지 않는다
    const g = this.gd, F = () => this.F(), r = 2.8 + F() * 1.6; g.save();
    const sm = g.createRadialGradient(x, y, 0, x, y, r * 5.5); sm.addColorStop(0, 'rgba(20,14,10,.38)'); sm.addColorStop(1, 'rgba(20,14,10,0)'); g.fillStyle = sm; g.beginPath(); g.arc(x, y, r * 5.5, 0, 6.2832); g.fill(); // 그을음
    for (let i = 0; i < 6; i++) { const a = F() * 6.2832, d = r * (1.8 + F() * 1.6), s = 1 + F() * 1.8; g.fillStyle = F() < .5 ? 'rgba(255,255,255,.5)' : 'rgba(10,8,18,.55)'; g.beginPath(); g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); g.lineTo(x + Math.cos(a + .7) * (d + s * 1.6), y + Math.sin(a + .7) * (d + s * 1.6)); g.lineTo(x + Math.cos(a - .7) * (d + s * 1.6), y + Math.sin(a - .7) * (d + s * 1.6)); g.closePath(); g.fill(); } // 튄 부스러기
    g.fillStyle = 'rgba(8,8,16,.96)'; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    g.strokeStyle = 'rgba(200,205,215,.85)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r + 1.2, 0, 6.2832); g.stroke(); g.strokeStyle = 'rgba(10,8,18,.7)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, r + 2.6, 0, 6.2832); g.stroke(); g.restore();
  }
  burnTo(x, y) { // 화염방사기: 불길이 닿은 자리(커서가 지나간 길)가 그을린다
    const b = this.burn; if (!b) return; const g = this.gd, d = Math.hypot(x - b.x, y - b.y);
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(60,30,12,.45)'; g.lineWidth = 58; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(x, y); g.stroke(); g.strokeStyle = 'rgba(10,5,2,.62)'; g.lineWidth = 30; g.stroke(); g.restore();
    b.n += d; if (b.n > 42) { b.n = 0; if (this.F() < .45) this.crack(x, y, 4, 38, 1.6); } b.x = x; b.y = y; this.markDmg();
  }
  held(dt) { // 매 프레임: 무기(3D) 그리기 + 누르고 있는 동안 이어지는 효과(총 연사 / 화염 분사)
    if (!this.weapon) return; this.vm.frame(dt, this.px, this.py);
    if (this.firing && this.weapon.id === 'gun') { this.fireAcc += dt; while (this.fireAcc > .105) { this.fireAcc -= .105; this.fire(this.px, this.py); } }
    if (this.burn && this.weapon.id === 'flame') this.flameStep(dt);
  }
  /* 폭탄: 아래에서 포물선으로 던진다 → 떨어진 자리에서 번쩍이며 깜빡이다 → 큰 범위로 펑! */
  throwBomb(tx, ty) { // 손에서 떠난 폭탄이 3D 로 날아가(멀어질수록 작아짐) 조준한 곳에 떨어진다
    if (this.bombs.length >= 4) return; sfx.whoosh();
    this.vm.throwBomb(tx, ty, (x, y, r) => { if (this.dead) return; const w = Math.max(30, r * 2.1), h = w * 1.1, el = document.createElement('div'); el.className = 'bomb'; el.innerHTML = BOMB_SVG; el.style.width = w + 'px'; el.style.height = h + 'px'; document.body.appendChild(el); const b = { x, y, w, h, el, tm: 0 }; this.bombs.push(b); this.landBomb(b); });
  }
  landBomb(b) {
    if (this.dead) return; const base = `translate3d(${b.x - b.w / 2}px,${b.y - b.h / 2}px,0)`; b.el.style.transform = base;
    // 쿵: 묵직한 충격 — 화면이 흔들리고 바닥에 먼지·균열, 폭탄이 한 번 낮게 튕긴다
    sfx.clunk(); sfx.bounce(1); this.shake(11); this.crack(b.x, b.y + b.h * .45, 6, 54, 2.2); this.dust(b.x, b.y + b.h * .45, 12, 'smoke'); this.dust(b.x, b.y + b.h * .45, 6, 'shard'); this.fx.push({ k: 'ring', x: b.x, y: b.y + b.h * .45, r: 6, max: 74, life: .3, t: 0, w: 6 }); this.markDmg();
    b.el.animate([{ transform: base + ' rotate(0deg)' }, { transform: `translate3d(${b.x - b.w / 2}px,${b.y - b.h / 2 - 22}px,0) rotate(8deg)`, offset: .45 }, { transform: base + ' rotate(0deg)' }], { duration: 230, easing: 'ease-out' }).onfinish = () => { if (!this.dead) { sfx.bounce(.45); this.dust(b.x, b.y + b.h * .45, 4, 'smoke'); } };
    const gaps = [220, 170, 135, 108, 88, 70, 56, 46]; let i = 0, on = false; const step = () => { // 번쩍이는 간격이 점점 빨라진다
      if (this.dead) return; if (i >= gaps.length) return this.explode(b); on = !on; b.el.classList.toggle('blink', on); sfx.fuse(i / gaps.length); b.tm = setTimeout(step, gaps[i++]);
    }; b.tm = setTimeout(step, 240);
  }
  explode(b) {
    const i = this.bombs.indexOf(b); if (i >= 0) this.bombs.splice(i, 1); b.el.remove(); if (this.dead) return; const { x, y } = b, R = 360;
    this.fx.push({ k: 'flash', life: .42, t: 0, a: .95 }); [[R, 15, .7], [R * .66, 9, .55], [R * .36, 6, .45]].forEach(([mx, w, l]) => this.fx.push({ k: 'ring', x, y, r: 10, max: mx, life: l, t: 0, w }));
    this.scorch(x, y, 200); this.crack(x, y, 17, 340, 5); for (let k = 0; k < 3; k++) { const a = this.F() * 6.2832, d = 110 + this.F() * 130; this.crack(x + Math.cos(a) * d, y + Math.sin(a) * d, 8, 150 + this.F() * 60, 3.4); }
    for (let k = 0; k < 46; k++) { const a = this.F() * 6.2832, sp = 280 + this.F() * 760; this.fx.push({ k: 'jet', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, a: 0, w: 0, s: 12 + this.F() * 12, life: .35 + this.F() * .3, t: 0 }); } // 불덩이
    this.dust(x, y, 64, 'shard'); this.dust(x, y, 16, 'chunk'); this.dust(x, y, 46, 'spark'); this.dust(x, y, 26, 'smoke');
    sfx.boom(); sfx.smash(); this.shake(30); this.markDmg(); try { navigator.vibrate && navigator.vibrate([70, 30, 110]); } catch { }
    for (const c of this.balls) { const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy) || 1; if (d < R + 40) { const f = 1900 * (1 - d / (R + 40)); c.vx += dx / d * f; c.vy += dy / d * f - 360; c.drag = false; } } // 근처 캡슐이 날아간다
  }
  flameStep(dt) { // 화염방사기: 노즐에서 조준한 곳까지 불길이 뻗고, 닿은 자리는 까맣게 타며 불씨·연기·열기가 남는다. 오래 태우면 타서 뚫린다
    const mzp = this.vm.muzzle(); if (!mzp) return; const F = () => this.F(), [mx, my] = mzp.s, tx = this.px, ty = this.py, dist = Math.max(90, Math.hypot(tx - mx, ty - my)), dir = Math.atan2(ty - my, tx - mx), sp0 = Math.min(1900, Math.max(560, dist / .36));
    const n = Math.max(6, Math.round(dt * 1100)); for (let i = 0; i < n; i++) { // 불길 원뿔: 노즐에선 좁고 목표 쪽으로 갈수록 퍼진다
      const core = F() < .3, a = dir + (F() - .5) * (core ? .05 : .15), sp = sp0 * (.85 + F() * .3), nz = (F() - .5) * (core ? 40 : 130), life = dist / sp * (.95 + F() * .25) + .07;
      this.fx.push({ k: 'jet', x: mx + Math.cos(dir) * F() * 14, y: my + Math.sin(dir) * F() * 14, vx: Math.cos(a) * sp - Math.sin(dir) * nz, vy: Math.sin(a) * sp + Math.cos(dir) * nz, a: 0, w: 0, s: core ? 7 + F() * 5 : 11 + F() * 11, sh: 2, hot: core, life, t: 0 });
    }
    // 닿은 자리: 사방으로 번지는 불꽃 + 강한 열기 + 연기 + 불씨
    for (let i = 0; i < 6; i++) { const a = F() * 6.2832, v = 90 + F() * 330; this.fx.push({ k: 'lick', x: tx + (F() - .5) * 30, y: ty + (F() - .5) * 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .8 - 30, s: 10 + F() * 14, life: .35 + F() * .45, t: 0 }); }
    this.fx.push({ k: 'bloom', x: tx, y: ty, r: 70 + F() * 40, life: .07, t: 0, a: 1.15 }); this.fx.push({ k: 'bloom', x: tx, y: ty, r: 230 + F() * 60, life: .08, t: 0, a: .3 }); this.fx.push({ k: 'bloom', x: mx, y: my, r: 60, life: .06, t: 0, a: .7 });
    this.softAcc += dt; this.crackAcc += dt; this.whoosh += dt; this.smokeAcc = (this.smokeAcc || 0) + dt; this.emberAcc = (this.emberAcc || 0) + dt;
    if (this.softAcc > .03) { // 그을음이 쌓인다(진한 중심 + 번진 가장자리 + 갈색 눌린 테두리)
      this.softAcc = 0; const g = this.gd; let gr = g.createRadialGradient(tx, ty, 0, tx, ty, 78); gr.addColorStop(0, 'rgba(8,4,2,.3)'); gr.addColorStop(.55, 'rgba(20,10,4,.16)'); gr.addColorStop(1, 'rgba(20,10,4,0)'); g.fillStyle = gr; g.beginPath(); g.arc(tx, ty, 78, 0, 6.2832); g.fill();
      if (F() < .35) { const R = 70 + F() * 30; gr = g.createRadialGradient(tx, ty, R * .55, tx, ty, R); gr.addColorStop(0, 'rgba(110,50,10,0)'); gr.addColorStop(.7, 'rgba(110,50,10,.2)'); gr.addColorStop(1, 'rgba(110,50,10,0)'); g.fillStyle = gr; g.beginPath(); g.arc(tx, ty, R, 0, 6.2832); g.fill(); }
      if (F() < .4) this.rise(tx + (F() - .5) * 60, ty + (F() - .5) * 40); this.burn.x = tx; this.burn.y = ty; this.markDmg();
    }
    if (this.smokeAcc > .05) { this.smokeAcc = 0; this.fx.push({ k: 'smoke', x: tx + (F() - .5) * 50, y: ty - 10, vx: (F() - .5) * 60, vy: -90 - F() * 90, a: 0, w: 0, s: 16 + F() * 16, life: 1.1 + F() * .7, t: 0 }); }
    if (this.emberAcc > .08) { this.emberAcc = 0; for (let i = 0; i < 2; i++) this.fx.push({ k: 'ember', x: tx + (F() - .5) * 90, y: ty + (F() - .5) * 70, s: 2 + F() * 4, life: 1.8 + F() * 1.6, t: 0, ph: F() * 6.28 }); }
    if (this.crackAcc > .45) { this.crackAcc = 0; this.crack(tx + (F() - .5) * 60, ty + (F() - .5) * 50, 5, 54, 1.8); this.blister(tx + (F() - .5) * 70, ty + (F() - .5) * 60); }
    if (this.whoosh > .12) { this.whoosh = 0; sfx.whoosh(); }
    // 한 곳을 오래 태우면 까맣게 타서 구멍이 난다
    const hs = this.heatSpot; if (hs && Math.hypot(hs.x - tx, hs.y - ty) < 60) hs.t += dt; else this.heatSpot = { x: tx, y: ty, t: 0, burned: 0 };
    const h = this.heatSpot; if (h.t > .9 && h.t - h.burned > .18) { h.burned = h.t; this.burnThrough(h.x, h.y, Math.min(120, 36 + (h.t - .9) * 38)); this.shake(2.5); }
    this.shake(1.2);
  }
  rise(x, y) { // 위로 번지는 그을음 줄기
    const g = this.gd, F = () => this.F(); g.save(); g.lineCap = 'round'; g.strokeStyle = 'rgba(14,8,4,.22)'; g.lineWidth = 5 + F() * 6; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (F() - .5) * 30, y - 30, x + (F() - .5) * 50, y - 60, x + (F() - .5) * 40, y - 90 - F() * 70); g.stroke(); g.restore();
  }
  blister(x, y) { // 열에 부푼 거품 자국
    const g = this.gd, F = () => this.F(), r = 4 + F() * 7; g.save(); g.fillStyle = 'rgba(30,14,6,.55)'; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); g.strokeStyle = 'rgba(255,170,70,.45)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x - 1, y - 1, r * .8, 3.4, 5.4); g.stroke(); g.restore();
  }
  burnThrough(x, y, R) { // 타서 뚫린 구멍: 울퉁불퉁한 검은 구멍 + 달아오른 테두리
    const g = this.gd, F = () => this.F(), pts = [], n = 18; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, r = R * (.72 + F() * .5); pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
    g.save(); g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.shadowColor = 'rgba(255,110,20,.9)'; g.shadowBlur = 22; g.strokeStyle = 'rgba(255,120,30,.7)'; g.lineWidth = 7; g.stroke(); g.shadowBlur = 0; g.fillStyle = 'rgba(4,2,1,.93)'; g.fill(); g.strokeStyle = 'rgba(90,40,10,.8)'; g.lineWidth = 3; g.stroke(); g.restore();
    for (let i = 0; i < 6; i++) { const p = pts[(F() * n) | 0]; this.fx.push({ k: 'ember', x: p[0], y: p[1], s: 2.5 + F() * 3.5, life: 2 + F() * 1.8, t: 0, ph: F() * 6.28 }); } this.markDmg();
  }
  markDmg() { if (!this.dmg) { this.dmg = true; this.paintUi(); } }
  /* ---------- 그리기: 균열·그을음 ---------- */
  crack(x, y, n, len, w) { // 깨진 유리: 충격점에서 가까울수록 잘게 부서진 각진 파편 무늬(보로노이) + 으깨져 빠진 조각 + 몇 줄의 긴 균열. (동심원·거미줄 모양 없음)
    const F = () => this.F(), TAU = 6.2832, R = Math.max(30, len * .9), D = Math.ceil(R * 2 + 10), c = D / 2, off = document.createElement('canvas'); off.width = off.height = D; const og = off.getContext('2d');
    const cnt = Math.max(16, Math.min(78, Math.round(14 + R * .2))), seeds = [[0, 0]];
    for (let i = 1; i < cnt; i++) { const r = R * (.03 + .97 * Math.pow(F(), 1.75)), a = F() * TAU; seeds.push([Math.cos(a) * r, Math.sin(a) * r]); } // 중심에 촘촘, 바깥은 성김
    const clip = (poly, nx, ny, cc) => { const out = []; for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i + 1) % poly.length], da = A[0] * nx + A[1] * ny - cc, db = B[0] * nx + B[1] * ny - cc; if (da <= 0) out.push(A); if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } return out; };
    const cells = seeds.map((sd, i) => { let poly = [[-R * 2, -R * 2], [R * 2, -R * 2], [R * 2, R * 2], [-R * 2, R * 2]]; for (let j = 0; j < seeds.length && poly.length; j++) { if (j === i) continue; const nx = seeds[j][0] - sd[0], ny = seeds[j][1] - sd[1]; poly = clip(poly, nx, ny, (seeds[j][0] + sd[0]) / 2 * nx + (seeds[j][1] + sd[1]) / 2 * ny); } return { poly, sd }; });
    og.save(); og.translate(c, c); og.lineJoin = 'round'; og.lineCap = 'round'; const lw = Math.max(.75, w * .42);
    for (const { poly, sd } of cells) { // 파편 면: 미세한 명암 + 중심부는 으깨져 빠진 조각(어두운 구멍)
      if (poly.length < 3) continue; const d = Math.hypot(sd[0], sd[1]); og.beginPath(); poly.forEach((p, k) => k ? og.lineTo(p[0], p[1]) : og.moveTo(p[0], p[1])); og.closePath();
      if (d < R * .2 && F() < .3) { og.fillStyle = 'rgba(6,5,14,.8)'; og.fill(); } else { og.fillStyle = F() < .5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.09)'; og.fill(); }
    }
    for (const { poly, sd } of cells) { // 파편 경계: 연한 하이라이트 → 검은 균열(중심에서 멀수록 가늘게)
      if (poly.length < 3) continue; const d = Math.hypot(sd[0], sd[1]), ww = Math.max(.6, lw * (1.25 - d / R * .7)); og.beginPath(); poly.forEach((p, k) => k ? og.lineTo(p[0], p[1]) : og.moveTo(p[0], p[1])); og.closePath();
      og.strokeStyle = 'rgba(255,255,255,.2)'; og.lineWidth = ww + 1.5; og.save(); og.translate(.7, .8); og.stroke(); og.restore(); og.strokeStyle = 'rgba(6,5,14,.94)'; og.lineWidth = ww; og.stroke();
    }
    og.restore(); og.globalCompositeOperation = 'destination-in'; const mk = og.createRadialGradient(c, c, 0, c, c, R); mk.addColorStop(0, 'rgba(0,0,0,1)'); mk.addColorStop(.62, 'rgba(0,0,0,.95)'); mk.addColorStop(1, 'rgba(0,0,0,0)'); og.fillStyle = mk; og.fillRect(0, 0, D, D);
    const g = this.gd; g.save(); g.drawImage(off, x - c, y - c);
    // 충격점에서 파편 영역 밖으로 길게 뻗는 균열 몇 줄 (끝으로 갈수록 가늘고 꺾이며 뻗음)
    g.lineCap = 'round'; g.lineJoin = 'round'; const base = F() * TAU, m = Math.max(3, Math.min(7, Math.round(n * .45)));
    for (let i = 0; i < m; i++) {
      let a = base + (i + F() * .7) * TAU / m, cx = x, cy = y, d = 0; const L = R * (.9 + F() * .8), pts = [[cx, cy, 0]]; while (d < L) { const st = 12 + F() * 16; a += F() < .14 ? (F() - .5) * 1.0 : (F() - .5) * .22; cx += Math.cos(a) * st; cy += Math.sin(a) * st; d += st; pts.push([cx, cy, d / L]); }
      for (let j = 1; j < pts.length; j++) { const ww = Math.max(.55, lw * 1.5 * (1 - pts[j][2] * .85)), p = pts[j - 1], q = pts[j];
        g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = ww + 1.5; g.beginPath(); g.moveTo(p[0] + .7, p[1] + .8); g.lineTo(q[0] + .7, q[1] + .8); g.stroke(); g.strokeStyle = 'rgba(6,5,14,.95)'; g.lineWidth = ww; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
    }
    g.fillStyle = 'rgba(6,5,14,.95)'; g.beginPath(); g.arc(x, y, Math.max(2.4, w * .9), 0, TAU); g.fill(); g.restore(); // 충격점
  }
  scorch(x, y, r) { const g = this.gd, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(12,6,3,.9)'); gr.addColorStop(.55, 'rgba(30,15,8,.55)'); gr.addColorStop(1, 'rgba(30,15,8,0)'); g.save(); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); g.restore(); }
  /* ---------- 파편·효과 ---------- */
  dust(x, y, n, k) {
    for (let i = 0; i < n; i++) {
      const a = this.F() * 6.2832, s = k === 'chunk' ? 120 + this.F() * 260 : k === 'shard' ? 150 + this.F() * 520 : k === 'spark' ? 200 + this.F() * 600 : k === 'smoke' ? 30 + this.F() * 90 : 40 + this.F() * 120;
      this.fx.push({ k, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (k === 'flame' ? 140 : 120), a: this.F() * 6.2832, w: (this.F() - .5) * 16, s: k === 'chunk' ? 9 + this.F() * 12 : k === 'shard' ? 5 + this.F() * 9 : k === 'smoke' ? 14 + this.F() * 16 : 2 + this.F() * 3, life: (k === 'smoke' ? .9 : k === 'flame' ? .45 : .7) + this.F() * .5, t: 0 });
    }
    if (this.fx.length > 1700) this.fx.splice(0, this.fx.length - 1700);
  }
  shake(a) { const app = document.getElementById('app'); if (!app || !app.animate) return; const kf = []; for (let i = 0; i < 9; i++) { const f = 1 - i / 9; kf.push({ transform: `translate(${(rnd(200) - 100) / 100 * a * f}px,${(rnd(200) - 100) / 100 * a * f}px)` }); } kf.push({ transform: 'none' }); app.animate(kf, { duration: 340 }); }
  /* ---------- 루프 ---------- */
  loop(t) {
    if (this.dead) return; const dt = Math.min(.033, (t - (this.last || t)) / 1000); this.last = t;
    if (!document.hidden) { this.stepBalls(dt); this.held(dt); this.drawFx(dt); }
    this.raf = requestAnimationFrame(t2 => this.loop(t2));
  }
  edgeHit(b, side, sp) { // 던진 캡슐이 화면 가장자리에 세게 부딪히면 그 자리가 깨진다
    if (sp < 420 || performance.now() - (b.ht || 0) < 220) return; b.ht = performance.now(); const k = Math.min(1, (sp - 420) / 1800);
    const x = side === 'l' ? 0 : side === 'r' ? this.W : Math.max(0, Math.min(this.W, b.x)), y = side === 't' ? 0 : side === 'b' ? this.H : Math.max(0, Math.min(this.H, b.y));
    this.crack(x, y, 6 + Math.round(k * 5), 70 + k * 150, 2.6 + k * 1.6); this.dust(x, y, 8 + Math.round(k * 16), 'shard'); this.fx.push({ k: 'ring', x, y, r: 6, max: 50 + k * 90, life: .26, t: 0 });
    sfx.smash(); this.shake(4 + k * 10); this.markDmg(); try { navigator.vibrate && navigator.vibrate(12 + k * 20); } catch { }
  }
  stepBalls(dt) {
    const W = this.W, FL = this.floor();
    for (const b of this.balls) {
      if (b.drag) { this.paintBall(b); continue; }
      b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.vx * dt / b.r * .7;
      if (b.x < b.r) { b.x = b.r; if (b.vx < 0) { this.edgeHit(b, 'l', -b.vx); b.vx *= -.55; } } else if (b.x > W - b.r) { b.x = W - b.r; if (b.vx > 0) { this.edgeHit(b, 'r', b.vx); b.vx *= -.55; } }
      if (b.y < b.r) { b.y = b.r; if (b.vy < 0) { this.edgeHit(b, 't', -b.vy); b.vy *= -.5; } } // 천장
      if (b.y > FL - b.r) { b.y = FL - b.r; if (b.vy > 0) { if (b.vy > 220) sfx.bounce(Math.min(1, b.vy / 900)); this.edgeHit(b, 'b', b.vy); b.vy *= -.42; b.vx *= .9; if (Math.abs(b.vy) < 70) b.vy = 0; } }
      if (b.y >= FL - b.r - .5 && b.vy === 0) { b.vx *= Math.pow(.88, dt * 60); b.a += b.vx * dt / b.r * .7; }
      this.paintBall(b);
    }
  }
  drawFx(dt) {
    const g = this.gx, W = this.W, H = this.H; g.clearRect(0, 0, W, H); if (!this.fx.length) return;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const p = this.fx[i]; p.t += dt; if (p.t > p.life) { this.fx.splice(i, 1); continue; } const u = p.t / p.life;
      if (p.k === 'flash') { g.fillStyle = `rgba(255,255,255,${(1 - u) * (p.a || .5)})`; g.fillRect(0, 0, W, H); }
      else if (p.k === 'ring') { g.strokeStyle = `rgba(255,255,255,${(1 - u) * .85})`; g.lineWidth = (p.w || 5) * (1 - u) + 1; g.beginPath(); g.arc(p.x, p.y, p.r + (p.max - p.r) * (1 - Math.pow(1 - u, 2)), 0, 6.2832); g.stroke(); }
      else if (p.k === 'muzzle') { g.save(); g.translate(p.x, p.y); g.rotate(p.ang); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - u; const gr = g.createRadialGradient(10, 0, 0, 10, 0, 34); gr.addColorStop(0, 'rgba(255,250,200,1)'); gr.addColorStop(.4, 'rgba(255,170,40,.8)'); gr.addColorStop(1, 'rgba(255,90,0,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(14, 0, 38, 16, 0, 0, 6.2832); g.fill(); g.fillStyle = 'rgba(255,245,190,.95)'; g.beginPath(); g.moveTo(-4, 0); g.lineTo(10, -4); g.lineTo(36, 0); g.lineTo(10, 4); g.closePath(); g.fill(); g.restore(); }
      else if (p.k === 'ember') { g.save(); const fl = .55 + .45 * Math.sin(p.t * 14 + p.ph), al = (1 - u) * fl; const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 3.2); gr.addColorStop(0, `rgba(255,200,90,${al})`); gr.addColorStop(.4, `rgba(255,90,20,${al * .7})`); gr.addColorStop(1, 'rgba(255,40,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.s * 3.2, 0, 6.2832); g.fill(); g.restore(); }
      else if (p.k === 'lick') { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .96; p.vy = p.vy * .96 - 50 * dt; g.save(); const r = p.s * (1 + u * .8), gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); gr.addColorStop(0, `rgba(255,236,150,${(1 - u) * .95})`); gr.addColorStop(.5, `rgba(255,110,20,${(1 - u) * .8})`); gr.addColorStop(1, 'rgba(190,25,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, 6.2832); g.fill(); g.restore(); }
      else if (p.k === 'bloom') { g.save(); g.globalAlpha = Math.min(1, p.a || 1); const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r); gr.addColorStop(0, 'rgba(255,238,160,.8)'); gr.addColorStop(.35, 'rgba(255,140,30,.55)'); gr.addColorStop(.75, 'rgba(230,60,10,.22)'); gr.addColorStop(1, 'rgba(200,30,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill(); g.restore(); }
      else if (p.k === 'tracer') { g.save(); g.globalAlpha = (1 - u) * .9; g.strokeStyle = 'rgba(255,236,160,.95)'; g.lineWidth = 2.4 * (1 - u) + .6; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x0, p.y0); g.lineTo(p.x1, p.y1); g.stroke(); g.restore(); }
      else {
        p.vy += (p.k === 'smoke' || p.k === 'flame' ? -60 : p.k === 'jet' ? -40 : p.k === 'casing' ? 1600 : 1300) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.w * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.a);
        if (p.k === 'jet') { const r = p.sh === 2 ? p.s * (.8 + 1.25 * u) : p.sh ? p.s * (1.25 - .55 * u) : p.s * (1 + u * 2.4); g.globalAlpha = Math.min(1, (1 - u * .8) * .92); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, p.hot ? 'rgba(255,255,240,1)' : u < .4 ? 'rgba(255,250,200,1)' : 'rgba(255,224,90,1)'); gr.addColorStop(.3, p.hot ? 'rgba(255,238,150,.98)' : 'rgba(255,196,60,.95)'); gr.addColorStop(.6, 'rgba(255,128,22,.82)'); gr.addColorStop(.85, 'rgba(214,44,6,.4)'); gr.addColorStop(1, 'rgba(160,20,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 6.2832); g.fill(); }
        else if (p.k === 'casing') { g.globalAlpha = 1 - u * .6; g.fillStyle = '#d9a441'; g.strokeStyle = 'rgba(27,19,64,.85)'; g.lineWidth = 1; g.fillRect(-4, -2, 8, 4); g.strokeRect(-4, -2, 8, 4); }
        else if (p.k === 'chunk') { g.globalAlpha = 1 - u * u; g.fillStyle = 'rgba(205,228,250,.85)'; g.strokeStyle = 'rgba(27,19,64,.7)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-p.s, -p.s * .5); g.lineTo(p.s * .9, -p.s * .8); g.lineTo(p.s * 1.1, p.s * .7); g.lineTo(-p.s * .4, p.s); g.closePath(); g.fill(); g.stroke(); }
        else if (p.k === 'shard') { g.globalAlpha = 1 - u * u; g.fillStyle = 'rgba(220,240,255,.9)'; g.strokeStyle = 'rgba(27,19,64,.6)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -p.s); g.lineTo(p.s * .7, p.s * .6); g.lineTo(-p.s * .8, p.s * .4); g.closePath(); g.fill(); g.stroke(); }
        else if (p.k === 'spark') { g.globalAlpha = 1 - u; g.fillStyle = u < .4 ? '#fff6a8' : '#ff9a2e'; g.beginPath(); g.arc(0, 0, p.s * (1 - u * .5), 0, 6.2832); g.fill(); }
        else if (p.k === 'flame') { g.globalAlpha = 1 - u; g.fillStyle = u < .3 ? '#fff6a8' : u < .6 ? '#ff9a2e' : '#ff4d2e'; g.beginPath(); g.arc(0, 0, 3 + p.s * (1 - u) * 2.2, 0, 6.2832); g.fill(); }
        else { const r = p.s * (1 + u * 2.4), gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(34,27,40,${(1 - u) * .6})`); gr.addColorStop(.6, `rgba(34,27,40,${(1 - u) * .35})`); gr.addColorStop(1, 'rgba(34,27,40,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 6.2832); g.fill(); }
        g.restore();
      }
    }
  }
  destroy() {
    this.dead = true; cancelAnimationFrame(this.raf); removeEventListener('resize', this._rs); removeEventListener('pointermove', this._mv); removeEventListener('pointerdown', this._dn, true); removeEventListener('pointerup', this._up); removeEventListener('pointercancel', this._up); removeEventListener('contextmenu', this._cm);
    this.bombs.forEach(b => { clearTimeout(b.tm); b.el.remove(); }); this.bombs = []; this.balls.forEach(b => b.el.remove()); this.balls = []; if (this.wp) this.wp.remove(); this.cd.remove(); this.cx.remove(); this.ui.remove(); this.xh.remove(); this.vm.destroy(); document.body.style.touchAction = ''; document.body.classList.remove('fps');
    document.querySelectorAll('.hhalf').forEach(n => n.remove());
  }
}
