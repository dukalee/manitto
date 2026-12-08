'use strict';
/* 1인칭 무기 뷰모델 — 작은 3D 렌더러(원근 투영 + 면별 음영 + 외곽선)로 총·화염방사기·망치·폭탄과 장갑 낀 팔을 입체로 그린다.
   카메라는 원점에서 +Z 를 본다(X 오른쪽, Y 아래, 단위 m). 무기 모델을 총구가 커서(크로스헤어) 방향을 향하도록 3D 회전해서 겨눈다. */
const D3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
/* ---------- 도형 빌더: 면 목록 → 바깥쪽 법선을 가진 다각형 ---------- */
function mkSolid(faces, col, opt) {
  opt = opt || {};
  let cx = 0, cy = 0, cz = 0, n = 0; faces.forEach(f => f.forEach(p => { cx += p[0]; cy += p[1]; cz += p[2]; n++; })); const c = [cx / n, cy / n, cz / n];
  return faces.map(f => {
    let nn = D3.norm(D3.cross(D3.sub(f[1], f[0]), D3.sub(f[2], f[0]))); const fc = [0, 0, 0]; f.forEach(p => { fc[0] += p[0] / f.length; fc[1] += p[1] / f.length; fc[2] += p[2] / f.length; });
    if (D3.dot(nn, D3.sub(fc, c)) < 0) nn = [-nn[0], -nn[1], -nn[2]]; return { pts: f, n: nn, col, emis: !!opt.emis, ol: opt.ol == null ? true : opt.ol, a: opt.a == null ? 1 : opt.a };
  });
}
const hexa = (P, col, opt) => mkSolid([[P[0], P[1], P[2], P[3]], [P[5], P[4], P[7], P[6]], [P[4], P[0], P[3], P[7]], [P[1], P[5], P[6], P[2]], [P[4], P[5], P[1], P[0]], [P[3], P[2], P[6], P[7]]], col, opt);
const box = (c, h, col, opt) => { const [x, y, z] = c, [a, b, d] = h; return hexa([[x - a, y - b, z - d], [x + a, y - b, z - d], [x + a, y + b, z - d], [x - a, y + b, z - d], [x - a, y - b, z + d], [x + a, y - b, z + d], [x + a, y + b, z + d], [x - a, y + b, z + d]], col, opt); };
const cyl = (c, r0, r1, len, sides, col, opt) => { // +Z 방향 원통/원뿔대: z∈[c.z, c.z+len]
  const faces = [], ring = (r, z) => Array.from({ length: sides }, (_, i) => { const a = i / sides * 6.2832; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, z]; }), A = ring(r0, c[2]), B = ring(r1, c[2] + len);
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; faces.push([A[i], A[j], B[j], B[i]]); } faces.push(A.slice().reverse()); faces.push(B); return mkSolid(faces, col, opt);
};
const sph = (c, r, col, opt, lat = 8, lon = 12) => { // r 이 [rx,ry,rz] 면 타원체
  const R = Array.isArray(r) ? r : [r, r, r], faces = [], P = (i, j) => { const a = i / lat * Math.PI, b = j / lon * 6.2832; return [c[0] + Math.sin(a) * Math.cos(b) * R[0], c[1] - Math.cos(a) * R[1], c[2] + Math.sin(a) * Math.sin(b) * R[2]]; };
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) faces.push([P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)]); return mkSolid(faces, col, opt);
};
/* ---------- 색 ---------- */
const C = { steel: [196, 204, 218], steelD: [112, 120, 138], dark: [50, 55, 68], darker: [28, 31, 40], poly: [58, 63, 78], glove: [66, 74, 100], gloveL: [98, 108, 140], cuff: [224, 228, 238], sleeve: [52, 66, 94], brass: [214, 168, 70], wood: [208, 154, 92], red: [226, 70, 52], yel: [255, 205, 60], hot: [255, 150, 40], bomb: [38, 42, 54] };
/* ---------- 손과 팔: 장갑 낀 손(손등/엄지) + 화면 밖에서 들어오는 소매 ---------- */
const handBack = (c, h) => box(c, h, C.glove);
function forearm(near, far, col = C.sleeve) { // near: 카메라 쪽(굵게, 화면 밖), far: 손목 쪽  — 각각 [x0,x1,y0,y1,z]
  const [ax0, ax1, ay0, ay1, az] = near, [bx0, bx1, by0, by1, bz] = far;
  return hexa([[ax0, ay0, az], [ax1, ay0, az], [ax1, ay1, az], [ax0, ay1, az], [bx0, by0, bz], [bx1, by0, bz], [bx1, by1, bz], [bx0, by1, bz]], col);
}
/* ---------- 무기 모델 (원점 = 손으로 쥔 지점) ---------- */
function buildPistol() {
  const s = [];
  s.push(...hexa([[-.0168, -.0845, 0], [.0168, -.0845, 0], [.0168, -.04, 0], [-.0168, -.04, 0], [-.0148, -.0815, .224], [.0148, -.0815, .224], [.0148, -.042, .224], [-.0148, -.042, .224]], C.steel)); // 슬라이드(앞쪽으로 살짝 좁아진다)
  s.push(...box([0, -.0848, .11], [.0035, .0003, .1], [244, 247, 252], { ol: false })); // 슬라이드 윗면 반사
  s.push(...box([.008, -.0849, .105], [.0062, .0002, .028], C.darker, { ol: false }));   // 탄피 배출구
  for (const z of [.145, .17]) s.push(...box([0, -.0842, z], [.0165, .0006, .0012], C.dark, { ol: false })); // 앞쪽 가로 홈
  for (let k = 0; k < 6; k++) s.push(...box([-.0168, -.062, .02 + k * .009], [.0006, .0165, .0016], C.dark, { ol: false })); // 슬라이드 세로 홈(왼쪽면)
  s.push(...box([0, -.064, .2275], [.0085, .0085, .0095], C.steelD));                    // 총구
  s.push(...box([0, -.034, .095], [.0145, .0085, .085], C.poly));                        // 프레임
  s.push(...box([0, -.012, .128], [.0125, .0165, .026], C.poly));                        // 방아쇠울
  s.push(...box([0, -.016, .106], [.0032, .011, .004], C.darker));                       // 방아쇠
  s.push(...hexa([[-.0165, -.042, 0], [.0165, -.042, 0], [.0165, .078, -.025], [-.0165, .078, -.025], [-.0165, -.042, .052], [.0165, -.042, .052], [.0165, .078, .027], [-.0165, .078, .027]], C.poly)); // 손잡이(뒤로 기울어짐)
  s.push(...box([0, .083, .001], [.0185, .005, .031], C.darker));                        // 탄창 받침
  s.push(...box([-.011, -.0868, .012], [.0035, .0045, .004], C.dark), ...box([.011, -.0868, .012], [.0035, .0045, .004], C.dark)); // 후방 조준기
  s.push(...box([0, -.0885, .208], [.0025, .0045, .003], C.dark));                       // 전방 조준기
  s.push(...box([0, -.0932, .208], [.0014, .0008, .0016], [255, 255, 255], { emis: true, ol: false })); // 전방 조준점(흰 점)
  s.push(...box([-.011, -.0918, .0125], [.0014, .0008, .0016], [255, 255, 255], { emis: true, ol: false }), ...box([.011, -.0918, .0125], [.0014, .0008, .0016], [255, 255, 255], { emis: true, ol: false })); // 후방 조준점
  const hand = [];
  hand.push(...sph([.004, .034, -.032], [.029, .05, .026], C.glove, { ol: .16 }, 12, 18));                  // 손등
  hand.push(...sph([-.0255, -.03, .036], [.0105, .0125, .046], C.gloveL, { ol: .16 }, 9, 14));            // 엄지
  for (let k = 0; k < 3; k++) hand.push(...sph([-.0245, .006 + k * .021, .008], [.0105, .0115, .016], C.gloveL, { ol: .16 }, 9, 14)); // 손가락 마디
  hand.push(...forearm([.01, .16, .12, .3, -.34], [-.03, .034, .004, .078, -.056]));               // 소매(화면 오른쪽 아래로)
  hand.push(...forearm([-.034, .036, .0, .08, -.067], [-.032, .036, .002, .08, -.052], C.cuff));    // 소맷부리
  return { solids: s, hands: hand, pos: [.165, .165, .43], pivot: [0, .02, .02], muzzle: [0, -.064, .238], eject: [.0168, -.07, .075], len: .24 };
}
function buildFlame() {
  const s = [];
  s.push(...box([0, -.05, .075], [.03, .028, .075], C.steelD));                           // 몸통(리시버)
  s.push(...box([0, -.0795, .075], [.02, .0005, .06], [230, 234, 242], { ol: false }));
  s.push(...cyl([0, -.05, .15], .019, .016, .42, 12, C.steel));                           // 긴 총열
  for (const z of [.2, .29, .38, .47]) s.push(...cyl([0, -.05, z], .0225, .0225, .014, 12, C.dark)); // 방열 링
  s.push(...cyl([0, -.05, .57], .016, .026, .045, 12, C.dark));                           // 노즐
  s.push(...cyl([0, -.05, .612], .0225, .0225, .004, 12, C.darker));                      // 노즐 입구
  s.push(...cyl([0, .008, .1], .036, .036, .34, 12, C.red));                               // 연료통
  s.push(...cyl([0, .008, .24], .0385, .0385, .035, 12, C.yel));                           // 경고 띠
  s.push(...cyl([0, .008, .1], .029, .029, .012, 12, C.steelD), ...cyl([0, .008, .428], .029, .029, .014, 12, C.steelD)); // 연료통 마개
  s.push(...box([0, -.103, .095], [.0085, .012, .0085], C.dark));                          // 압력계 받침
  s.push(...cyl([-.002, -.123, .095], .017, .017, .006, 14, [248, 248, 250]));             // 압력계 판
  s.push(...hexa([[-.014, -.012, -.005], [.014, -.012, -.005], [.014, .09, -.03], [-.014, .09, -.03], [-.014, -.012, .045], [.014, -.012, .045], [.014, .09, .02], [-.014, .09, .02]], C.poly)); // 권총 손잡이
  s.push(...box([0, .075, .39], [.013, .045, .02], C.poly));                               // 앞 손잡이
  const hand = [];
  hand.push(...box([.003, .028, -.032], [.031, .058, .03], C.glove), ...box([-.0262, -.02, .02], [.0088, .0088, .036], C.gloveL)); // 오른손
  hand.push(...forearm([.03, .16, .1, .3, -.5], [-.032, .034, .005, .08, -.058]));
  hand.push(...box([-.005, .068, .385], [.028, .05, .032], C.glove), ...box([-.036, .03, .385], [.009, .009, .038], C.gloveL)); // 왼손(앞 손잡이)
  hand.push(...forearm([-.34, -.2, .2, .4, .0], [-.03, .03, .1, .17, .36], C.sleeve));      // 왼팔(화면 왼쪽 아래에서)
  return { solids: s, hands: hand, pos: [.18, .2, .6], pivot: [0, .02, .02], muzzle: [0, -.05, .616], eject: null, len: .62 };
}
function buildHammer() {
  const s = [];
  s.push(...box([0, -.2, 0], [.0125, .2, .0125], C.wood));                                // 손잡이
  s.push(...box([0, -.045, 0], [.0138, .058, .0138], C.dark));                            // 그립 감개
  s.push(...box([0, -.425, 0], [.062, .038, .036], C.steel));                             // 머리
  s.push(...box([-.0665, -.425, 0], [.0065, .039, .037], C.steelD), ...box([.0665, -.425, 0], [.0065, .039, .037], C.steelD)); // 타격면
  s.push(...box([0, -.3735, 0], [.018, .013, .018], C.steelD));                           // 목 부분
  s.push(...box([0, -.427, 0], [.0625, .0008, .0365], [240, 244, 250], { ol: false }));    // 윗면 반사
  const hand = [];
  hand.push(...sph([0, .0, 0], [.034, .05, .033], C.glove, { ol: .16 }, 12, 18), ...sph([-.032, -.02, .012], [.0105, .028, .02], C.gloveL, { ol: .16 }, 9, 14));
  hand.push(...forearm([.03, .17, .14, .32, -.4], [-.034, .034, .03, .09, -.06]), ...forearm([-.036, .036, .0, .095, -.075], [-.034, .034, .002, .092, -.058], C.cuff));
  return { solids: s, hands: hand, pos: [.19, .34, .5], pivot: [0, 0, 0], head: [0, -.425, 0], len: .5, rest: { pitch: -.62, roll: .24 } };
}
function buildBomb() {
  const s = [];
  s.push(...sph([0, -.05, 0], .047, C.bomb, { ol: .3 }, 14, 22));                          // 몸통
  s.push(...sph([-.016, -.07, -.036], [.011, .006, .005], [250, 252, 255], { emis: true, ol: false }, 5, 8)); // 하이라이트
  s.push(...cyl([0, -.1, 0], .0145, .0175, .016, 10, C.steel));                            // 뚜껑
  s.push(...box([.004, -.118, 0], [.0035, .012, .0035], [201, 164, 106]), ...box([.016, -.141, 0], [.0035, .014, .0035], [186, 148, 92])); // 심지(꺾여 올라감)
  s.push(...sph([.02, -.158, 0], .0085, [255, 214, 90], { emis: true, ol: false }, 6, 10)); // 심지 불꽃
  const hand = [];
  hand.push(...sph([0, .012, -.006], [.046, .028, .05], C.glove, { ol: .16 }, 10, 16));      // 손바닥(아래에서 받침)
  for (let i = 0; i < 4; i++) { hand.push(...sph([-.048, -.034 + i * .0, -.026 + i * .02], [.012, .02, .0135], C.gloveL, { ol: .16 }, 8, 12)); } // 왼쪽을 감싼 손가락
  hand.push(...sph([.046, -.036, .0], [.0125, .022, .015], C.gloveL, { ol: .16 }, 8, 12), ...sph([.044, -.03, .028], [.0115, .02, .014], C.gloveL, { ol: .16 }, 8, 12)); // 오른쪽 손가락
  hand.push(...sph([-.026, -.085, .03], [.012, .013, .028], C.gloveL, { ol: .16 }, 8, 12)); // 엄지(위에서 누름)
  hand.push(...forearm([.02, .17, .13, .3, -.36], [-.04, .04, .02, .08, -.07]), ...forearm([-.043, .043, .012, .082, -.082], [-.04, .04, .014, .08, -.066], C.cuff));
  return { solids: s, hands: hand, pos: [.2, .27, .5], pivot: [0, 0, 0], len: .12 };
}

class ViewModel {
  constructor() {
    const cv = this.cv = document.createElement('canvas'); cv.className = 'vm-cv'; cv.hidden = true; document.body.appendChild(cv); this.g = cv.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2); this.t = 0; this.kick = 0; this.m = null; this.id = ''; this.px = 0; this.py = 0; this.anim = null; this.fly = null; this.cache = {}; this.xf = null; this.size();
    this._rs = () => this.size(); addEventListener('resize', this._rs);
  }
  size() { const cv = this.cv; this.W = innerWidth; this.H = innerHeight; cv.width = this.W * this.dpr; cv.height = this.H * this.dpr; cv.style.width = this.W + 'px'; cv.style.height = this.H + 'px'; this.f = Math.min(this.H * .98, this.W * 1.6); this.cx = this.W / 2; this.cy = this.H * .46; } // 세로로 긴 화면에서는 가로폭 기준으로 줄인다
  setWeapon(id) { this.id = id; this.m = this.cache[id] || (this.cache[id] = ({ gun: buildPistol, flame: buildFlame, hammer: buildHammer, bomb: buildBomb })[id]()); this.cv.hidden = false; this.anim = null; this.kick = 0; }
  hide() { this.m = null; this.cv.hidden = true; this.anim = null; }
  /* 화면 좌표 → 카메라 공간의 방향/점 */
  ray(px, py) { return [(px - this.cx) / this.f, (py - this.cy) / this.f, 1]; }
  /* 모델 점 q 를 (yaw,pitch,roll) 로 회전(pivot 기준) 후 pos 로 이동 */
  static rot(q, pv, yaw, pitch, roll) {
    let x = q[0] - pv[0], y = q[1] - pv[1], z = q[2] - pv[2], c, s, t;
    c = Math.cos(roll); s = Math.sin(roll); t = x * c - y * s; y = x * s + y * c; x = t;                 // roll (Z)
    c = Math.cos(pitch); s = Math.sin(pitch); t = y * c - z * s; z = y * s + z * c; y = t;               // pitch (X): + = 앞쪽이 위로
    c = Math.cos(yaw); s = Math.sin(yaw); t = x * c + z * s; z = -x * s + z * c; x = t;                  // yaw (Y): + = 앞쪽이 오른쪽으로
    return [x, y, z];
  }
  static clipNear(pts, zn) { const out = []; for (let i = 0; i < pts.length; i++) { const A = pts[i], B = pts[(i + 1) % pts.length], ia = A[2] >= zn, ib = B[2] >= zn; if (ia) out.push(A); if (ia !== ib) { const t = (zn - A[2]) / (B[2] - A[2]); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, zn]); } } return out; }
  proj(p) { return [this.cx + this.f * p[0] / p[2], this.cy + this.f * p[1] / p[2]]; }
  kickBack(a = 1) { this.kick = Math.min(1.3, this.kick + a); }
  /* 현재 자세(회전·이동) 계산: 총·화염방사기는 총구가 커서를 향하고, 망치·폭탄은 쥔 자세 */
  pose(px, py) {
    const m = this.m, T = this.t, kk = this.kick, sw = [Math.sin(T * 1.7) * .004, Math.cos(T * 2.3) * .003, 0];
    const kz = this.W < 640 ? 1.5 : 1, pz = m.pos[2] * kz, kx = Math.min(1, this.W * .3 / (this.f * m.pos[0] / pz)); // 폭이 좁으면 무기를 멀리(작게) 두고 중앙 쪽으로 당겨 화면 밖으로 나가지 않게 한다
    let pos = [m.pos[0] * kx + sw[0], m.pos[1] + sw[1], pz + sw[2]], yaw = 0, pitch = 0, roll = 0;
    if (this.id === 'gun' || this.id === 'flame') {
      const d = this.ray(px, py), far = 9, Tp = [d[0] * far, d[1] * far, far], M0 = [pos[0] + m.muzzle[0] - m.pivot[0], pos[1] + m.muzzle[1] - m.pivot[1], pos[2] + m.muzzle[2] - m.pivot[2]];
      const v = D3.norm(D3.sub(Tp, M0)); yaw = Math.max(-.85, Math.min(.5, Math.atan2(v[0], v[2]))); pitch = Math.max(-.25, Math.min(.9, Math.asin(Math.max(-1, Math.min(1, -v[1])))));
      pos = [pos[0], pos[1] + .004 * kk, pos[2] - .03 * kk]; pitch += .07 * kk; roll = this.id === 'gun' ? .3 : .12; // 살짝 기울여(캔트) 옆면이 더 보인다
    } else if (this.id === 'hammer') { pitch = m.rest.pitch; roll = m.rest.roll; }
    else if (this.id === 'bomb') { pitch = -.1; }
    const a = this.anim; if (a) { const r = a.update(this); if (r) { pos = r.pos; yaw = r.yaw; pitch = r.pitch; roll = r.roll; } }
    return { pos, yaw, pitch, roll };
  }
  /* 모델 한 점의 현재 화면 좌표(총구·탄피 배출구 등) */
  mapPoint(q, ps) { const m = this.m, r = ViewModel.rot(q, m.pivot, ps.yaw, ps.pitch, ps.roll), w = [r[0] + ps.pos[0], r[1] + ps.pos[1], r[2] + ps.pos[2]]; return { w, s: this.proj(w) }; }
  muzzle() { return this.xf ? this.xf.muzzle : null; }
  eject() { return this.xf ? this.xf.eject : null; }
  frame(dt, px, py) {
    if (!this.m) return; this.t += dt; this.kick *= Math.pow(.0009, dt); this.px = px; this.py = py; const m = this.m, g = this.g, ps = this.pose(px, py), D = this.dpr;
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, this.W, this.H); if (this.fly) this.drawFly(g, dt);
    // 모델 → 카메라 공간
    const polys = [], L = D3.norm([-.35, -.85, -.42]), parts = [m.solids, m.hands];
    if (this.id === 'bomb' && this.anim && this.anim.hideBomb) parts[0] = [];
    for (const list of parts) for (const p of list) {
      const w = p.pts.map(q => { const r = ViewModel.rot(q, m.pivot, ps.yaw, ps.pitch, ps.roll); return [r[0] + ps.pos[0], r[1] + ps.pos[1], r[2] + ps.pos[2]]; });
      let wc = w; if (w.some(q => q[2] < .08)) { wc = ViewModel.clipNear(w, .08); if (wc.length < 3) continue; } const n = ViewModel.rot(p.n, [0, 0, 0], ps.yaw, ps.pitch, ps.roll), c = [0, 0, 0]; wc.forEach(q => { c[0] += q[0] / wc.length; c[1] += q[1] / wc.length; c[2] += q[2] / wc.length; });
      if (D3.dot(n, c) > 0) continue; // 뒷면
      polys.push({ w: wc, n, z: c[2], p });
    }
    polys.sort((a, b) => b.z - a.z); g.lineJoin = 'round'; g.lineCap = 'round';
    for (const o of polys) {
      const p = o.p, br = p.emis ? 1 : .46 + .54 * Math.max(0, D3.dot(o.n, L)), col = p.col; g.beginPath();
      o.w.forEach((q, i) => { const s = this.proj(q); i ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); }); g.closePath();
      g.fillStyle = `rgb(${Math.min(255, col[0] * br) | 0},${Math.min(255, col[1] * br) | 0},${Math.min(255, col[2] * br) | 0})`; g.fill();
      if (p.ol) { g.strokeStyle = `rgba(27,19,64,${p.ol === true ? .9 : p.ol})`; g.lineWidth = Math.max(1.4, Math.min(3.2, this.f * .006 / o.z * .55)); g.stroke(); }
    }
    this.xf = { muzzle: m.muzzle ? this.mapPoint(m.muzzle, ps) : null, eject: m.eject ? this.mapPoint(m.eject, ps) : null, ps };
    if (this.xf.muzzle) { const a = this.xf.muzzle.s; this.xf.muzzleXY = a; }
  }
  /* ---- 망치: 들어 올렸다가 조준 지점으로 내리찍는다(머리 위치가 3D 로 목표점에 닿는다) ---- */
  swing(px, py, onHit) {
    const m = this.m, d = this.ray(px, py), Th = [d[0] * 1.05, d[1] * 1.05, 1.05], head = m.head, t0 = this.t; let hit = false;
    const rest = { pos: [m.pos[0], m.pos[1], m.pos[2]], yaw: 0, pitch: m.rest.pitch, roll: m.rest.roll };
    const ease = u => u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    this.anim = { update: vm => {
      const u = (vm.t - t0) / .62; if (u >= 1) { vm.anim = null; return null; }
      let pos, yaw, pitch, roll;
      const wind = { pos: [rest.pos[0] + .03, rest.pos[1] - .13, rest.pos[2] - .05], yaw: 0, pitch: .62, roll: .1 };
      const st = { yaw: Math.atan2(Th[0], Th[2]) * .6, pitch: -1.42, roll: 0 }; const R = ViewModel.rot(head, m.pivot, st.yaw, st.pitch, st.roll); st.pos = [Th[0] - R[0], Th[1] - R[1], Th[2] - R[2]];
      const lerp = (A, B, k) => ({ pos: A.pos.map((v, i) => v + (B.pos[i] - v) * k), yaw: A.yaw + (B.yaw - A.yaw) * k, pitch: A.pitch + (B.pitch - A.pitch) * k, roll: A.roll + (B.roll - A.roll) * k });
      let r; if (u < .3) r = lerp(rest, wind, ease(u / .3)); else if (u < .5) r = lerp(wind, st, Math.pow((u - .3) / .2, 1.6)); else if (u < .64) { r = st; if (!hit) { hit = true; onHit && onHit(); } } else r = lerp(st, rest, ease((u - .64) / .36));
      return r;
    } };
  }
  /* ---- 폭탄: 손에서 떠나 조준한 방향 먼 곳으로 포물선 비행(원근으로 작아진다). 도착하면 onLand(x,y,크기배율) ---- */
  throwBomb(px, py, onLand) {
    const m = this.m, d = this.ray(px, py), land = [d[0] * 1.7, d[1] * 1.7, 1.7], t0 = this.t, dur = .62, from = [m.pos[0], m.pos[1] - .06, m.pos[2] + .04];
    const apex = .22 + Math.hypot(d[0], d[1]) * .12; this.anim = { hideBomb: true, update: vm => { const u = (vm.t - t0) / .5; if (u >= 1) { vm.anim = null; return null; } return { pos: [m.pos[0] + .02 * Math.sin(u * 3.14), m.pos[1] + .07 * Math.sin(u * 3.14) - .02, m.pos[2] + .06 * Math.sin(u * 3.14)], yaw: 0, pitch: -.1 - .5 * Math.sin(Math.min(1, u * 2) * 3.14), roll: 0 }; } };
    this.fly = { t0, dur, from, land, apex, onLand, rot: 0 };
  }
  drawFly(g, dt) {
    const F = this.fly, u = Math.min(1, (this.t - F.t0) / F.dur), e = u, p = [F.from[0] + (F.land[0] - F.from[0]) * e, F.from[1] + (F.land[1] - F.from[1]) * e - 4 * F.apex * u * (1 - u), F.from[2] + (F.land[2] - F.from[2]) * Math.pow(e, .8)];
    const s = this.proj(p), r = this.f * .06 / p[2]; F.rot += dt * 7; g.save(); g.translate(s[0], s[1]); g.rotate(F.rot);
    const gr = g.createRadialGradient(-r * .3, -r * .35, r * .1, 0, 0, r); gr.addColorStop(0, '#6a7284'); gr.addColorStop(.5, '#2b303d'); gr.addColorStop(1, '#0b0c11'); g.fillStyle = gr; g.strokeStyle = '#1b1340'; g.lineWidth = Math.max(2, r * .09); g.beginPath(); g.arc(0, 0, r, 0, 6.2832); g.fill(); g.stroke();
    g.fillStyle = '#c9a46a'; g.strokeStyle = '#1b1340'; g.lineWidth = 2; g.fillRect(-r * .22, -r * 1.25, r * .44, r * .38); g.strokeRect(-r * .22, -r * 1.25, r * .44, r * .38); g.restore();
    if (u >= 1) { this.fly = null; F.onLand && F.onLand(s[0], s[1], r); }
  }
  destroy() { removeEventListener('resize', this._rs); this.cv.remove(); }
}
