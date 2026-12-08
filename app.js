'use strict';
/* 마니또 — 방장 브라우저가 WebRTC(PeerJS) 호스트. 서버 코드 없음. (머신/효과음은 gacha.js) */
const $app = document.getElementById('app');
const $ = s => document.getElementById(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
const rnd = n => { const a = new Uint32Array(1); const lim = 2 ** 32 - (2 ** 32 % n); do crypto.getRandomValues(a); while (a[0] >= lim); return a[0] % n; };
const rf = () => rnd(1000) / 1000 - .5;
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* 저장소: 브라우저에 흔적이 남지 않도록 localStorage 는 쓰지 않는다. sessionStorage 는 탭을 닫으면 사라지고, 새로고침에서는 유지된다. */
const store = {
  get: k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del: k => { try { sessionStorage.removeItem(k); } catch { } },
  keys: () => { try { return Object.keys(sessionStorage); } catch { return []; } },
};
try { // 이전 버전이 localStorage 에 남긴 방/참가 정보는 sessionStorage 로 옮겨(같은 탭 새로고침 때 방이 사라지지 않게) localStorage 에서는 지운다
  Object.keys(localStorage).filter(k => k.startsWith('manitto:')).forEach(k => {
    if (k !== 'manitto:mute' && sessionStorage.getItem(k) === null) sessionStorage.setItem(k, localStorage.getItem(k));
    localStorage.removeItem(k);
  });
} catch { }
const peerId = room => 'manitto-' + room;
/* WebRTC 연결 설정 — STUN 여러 개 + TURN(중계). 방화벽/모바일 데이터처럼 직접 연결이 막힌 망은 TURN 이 필요하다.
   TURN_EXTRA 에 직접 구한 TURN 서버(특히 turns:…:443?transport=tcp)를 넣으면 가장 먼저 시도한다. */
const TURN_EXTRA = []; // 예: [{ urls: ['turns:turn.example.com:443?transport=tcp'], username: '…', credential: '…' }]
const PEER_OPTS = {
  debug: 0,
  config: {
    iceCandidatePoolSize: 4,
    iceServers: [
      ...TURN_EXTRA,
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
      { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
    ],
  },
};
const FATAL_PEER_ERRORS = ['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed', 'ssl-unavailable', 'invalid-id', 'browser-incompatible'];
const colOf = s => [...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % 5;
const copy = async (t, btn) => { try { await navigator.clipboard.writeText(t); } catch { prompt('복사하세요', t); } if (btn) { const o = btn.textContent; btn.textContent = '복사됨!'; setTimeout(() => btn.textContent = o, 1200); } };
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/* ---------- 안내 팝업 (페이지를 이동해도 유지되도록 body에 붙인다) ---------- */
function notice(title, msg) {
  const d = document.createElement('div'); d.className = 'modal'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
  d.innerHTML = `<div class="modal-box"><h2 class="t">${esc(title)}</h2><p class="m" style="margin-top:10px">${esc(msg)}</p><button class="btn" id="mok">확인</button></div>`;
  document.body.appendChild(d); const ok = d.querySelector('#mok'); ok.onclick = () => d.remove(); ok.focus();
}
/* ---------- 머신 / 효과 ---------- */
let G = null;
const killG = () => { if (G) { G.destroy(); G = null; } };
const mount = (names, opts) => { killG(); G = new Gacha($('mhost'), names, opts); return G; };
(() => { // 소리 켜기/끄기
  const b = document.createElement('button'); b.className = 'snd'; b.setAttribute('aria-label', '효과음 켜기/끄기');
  const paint = () => b.textContent = sfx.muted ? '🔇' : '🔊'; paint();
  b.onclick = () => { sfx.toggle(); paint(); sfx.tick(); }; document.body.appendChild(b);
})();
function confetti(x, y, pal, count = 160) {
  let cv = $('fx'); if (!cv) { cv = document.createElement('canvas'); cv.id = 'fx'; document.body.appendChild(cv); }
  const dpr = Math.min(devicePixelRatio || 1, 2); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr); const cols = pal || [...COLS, '#fffdf2', '#ffdf3d'];
  const P = Array.from({ length: count }, () => { const a = -Math.PI / 2 + rf() * 2.6, v = 300 + rnd(750); return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + rnd(8), h: 8 + rnd(12), r: rnd(628) / 100, vr: rf() * 16, c: cols[rnd(cols.length)], s: rnd(3), life: 2.2 + rnd(1600) / 1000 }; });
  const t0 = performance.now(); let last = t0;
  const f = t => {
    const dt = Math.min(.033, (t - last) / 1000); last = t; const age = (t - t0) / 1000; g.clearRect(0, 0, innerWidth, innerHeight); let alive = 0;
    for (const p of P) {
      if (age > p.life) continue; alive++; p.vy += 900 * dt; p.vx *= .992; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.globalAlpha = Math.min(1, (p.life - age) * 2); g.fillStyle = p.c; g.strokeStyle = '#1b1340'; g.lineWidth = 1.5;
      if (p.s === 0) { g.beginPath(); g.arc(0, 0, p.w / 2, 0, 6.28); g.fill(); g.stroke(); }
      else { g.scale(1, Math.abs(Math.cos(p.r * 2)) * .9 + .1); g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h); }
      g.restore();
    }
    if (alive) requestAnimationFrame(f); else cv.remove();
  };
  requestAnimationFrame(f);
}
function rings(x, y) { for (let i = 0; i < 3; i++) setTimeout(() => { const r = document.createElement('i'); r.className = 'fx-ring'; r.style.left = x + 'px'; r.style.top = y + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 900); }, i * 140); }
async function playShuffle(st) { // 손잡이 → 흔들기 → 완료 (이름은 숨김)
  const g = G; if (!g) return; const live = () => G === g && st.isConnected;
  st.textContent = '손잡이를 돌려요…'; g.leds('fast'); g.hideNames(true); await g.autoTurn(1080, 1500); if (!live()) return;
  st.textContent = '쾅쾅 섞는 중!'; g.shake(true); g.stir(1); sfx.rattle(); const iv = setInterval(() => { sfx.rattle(); vibrate30(); }, 420);
  await sleep(2700); clearInterval(iv); if (!live()) return; g.shake(false); g.stir(0);
  g.leds('win'); sfx.chime(); st.textContent = '섞기 완료!'; await sleep(1300); if (G === g) g.leds('');
}
const vibrate30 = () => { try { navigator.vibrate && navigator.vibrate(30); } catch { } };


/* ---------- 마니또 관계도 이미지 (방장용 PNG) ---------- */
async function saveCycleImage(room) {
  await Promise.all([document.fonts.load('40px "Black Han Sans"'), document.fonts.load('30px Jua')]).catch(() => { });
  const as = room.assignments, seen = new Set(), order = [];
  for (const s of room.participants.map(p => p.name)) { let c = s; while (c && !seen.has(c)) { seen.add(c); order.push(c); c = as[c]; } }
  const N = order.length, rn = N <= 12 ? 58 : N <= 20 ? 46 : N <= 30 ? 40 : 34, R = Math.max(330, N * (2 * rn + (N <= 12 ? 34 : 96)) / (2 * Math.PI));
  const W = Math.ceil(2 * (R + rn + 70)), head = 190, H = W + head + 70, cx = W / 2, cy = head + W / 2 - 10;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#fff3a8'); bg.addColorStop(.5, '#ffdf3d'); bg.addColorStop(1, '#ffcf1f'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1b1340';
  let tf = 64; g.font = `${tf}px "Black Han Sans", sans-serif`; while (g.measureText(room.name + ' 마니또').width > W - 120 && tf > 28) { tf -= 4; g.font = `${tf}px "Black Han Sans", sans-serif`; }
  g.fillText(room.name + ' 마니또', W / 2, 84); g.globalAlpha = .75; g.font = '30px Jua, sans-serif'; g.fillText(`마니또 관계도 · ${N}명 · 화살표는 "챙겨줄 사람" 방향`, W / 2, 142); g.globalAlpha = 1;
  const pos = {}; order.forEach((n, i) => { const a = -Math.PI / 2 + i / N * Math.PI * 2; pos[n] = [cx + Math.cos(a) * R, cy + Math.sin(a) * R]; });
  g.lineCap = 'round'; g.lineJoin = 'round';
  order.forEach(n => { // 화살표
    const t = as[n], A = pos[n], B = pos[t]; if (!B) return; const th = Math.atan2(B[1] - A[1], B[0] - A[0]), s = rn + 5, e = rn + 12;
    const x1 = A[0] + Math.cos(th) * s, y1 = A[1] + Math.sin(th) * s, x2 = B[0] - Math.cos(th) * e, y2 = B[1] - Math.sin(th) * e;
    g.strokeStyle = '#1b1340'; g.lineWidth = 5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - Math.cos(th) * 8, y2 - Math.sin(th) * 8); g.stroke();
    g.fillStyle = '#ff5a8a'; g.lineWidth = 4; g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - Math.cos(th - .45) * 30, y2 - Math.sin(th - .45) * 30); g.lineTo(x2 - Math.cos(th + .45) * 30, y2 - Math.sin(th + .45) * 30); g.closePath(); g.fill(); g.stroke();
  });
  order.forEach((n, i) => { // 캡슐 노드
    const [x, y] = pos[n]; g.save(); g.translate(x, y);
    g.beginPath(); g.arc(0, 0, rn, Math.PI, 0); g.closePath(); g.fillStyle = COLS[i % 5]; g.fill();
    g.beginPath(); g.arc(0, 0, rn, 0, Math.PI); g.closePath(); g.fillStyle = '#fffdf2'; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#1b1340'; g.beginPath(); g.arc(0, 0, rn - 2.5, 0, 6.2832); g.stroke(); g.beginPath(); g.moveTo(-rn, 0); g.lineTo(rn, 0); g.stroke();
    g.fillStyle = '#ffffffb3'; g.beginPath(); g.ellipse(-rn * .42, -rn * .52, rn * .2, rn * .11, -.6, 0, 6.2832); g.fill();
    let f = Math.round(rn * .5), t = n; g.font = `${f}px Jua, sans-serif`; const maxW = rn * 1.7;
    while (g.measureText(t).width > maxW && f > 12) { f -= 1; g.font = `${f}px Jua, sans-serif`; }
    while (g.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -1);
    if (t !== n) t += '…';
    const w = g.measureText(t).width + 16, h = f * 1.5; g.fillStyle = '#fffdf2'; g.strokeStyle = '#1b1340'; g.lineWidth = 3.5; g.beginPath();
    if (g.roundRect) g.roundRect(-w / 2, -h / 2, w, h, h / 2.2); else g.rect(-w / 2, -h / 2, w, h); g.fill(); g.stroke();
    g.fillStyle = '#1b1340'; g.fillText(t, 0, 2); g.restore();
  });
  g.fillStyle = '#ffffff'; g.strokeStyle = '#1b1340'; g.lineWidth = 8; g.font = '84px "Black Han Sans", sans-serif'; g.strokeText('마니또', cx, cy - 14); g.fillText('마니또', cx, cy - 14);
  g.fillStyle = '#1b1340'; g.font = '32px Jua, sans-serif'; g.fillText(`${N}명이 하나로 이어졌어요`, cx, cy + 50);
  g.globalAlpha = .6; g.font = '26px Jua, sans-serif'; g.fillText('방장만 보는 결과예요. 다른 사람에게는 비밀!', W / 2, H - 34); g.globalAlpha = 1;
  const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const blob = await new Promise(r => cv.toBlob(r, 'image/png')), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `${room.name.replace(/[\/:*?"<>|]/g, '_')}_마니또_${stamp}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- 내 마니또 결과 이미지 (참가자용 PNG) — 스마트폰은 공유 시트로 갤러리에 저장, PC는 다운로드 ---------- */
async function renderResultImage(name, target, col, room) {
  await Promise.all([document.fonts.load('40px "Black Han Sans"'), document.fonts.load('30px Jua')]).catch(() => { });
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#fff3a8'); bg.addColorStop(.5, '#ffdf3d'); bg.addColorStop(1, '#ffcf1f'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1b1340';
  const fit = (txt, font, maxW, size, min) => { let f = size; g.font = `${f}px ${font}`; while (g.measureText(txt).width > maxW && f > min) { f -= 2; g.font = `${f}px ${font}`; } return txt; };
  g.fillStyle = '#ffffff'; g.strokeStyle = '#1b1340'; g.lineWidth = 12; g.lineJoin = 'round'; g.font = '110px "Black Han Sans", sans-serif'; g.strokeText('마니또 뽑기', W / 2, 150); g.fillText('마니또 뽑기', W / 2, 150);
  g.fillStyle = '#1b1340'; g.globalAlpha = .8; g.fillText(fit(room || '', 'Jua, sans-serif', W - 160, 44, 24), W / 2, 250); g.globalAlpha = 1;
  g.fillText(fit(`${name}님의 뽑기 결과`, 'Jua, sans-serif', W - 160, 56, 28), W / 2, 330);
  const cx = W / 2, cy = 560, R = 190; // 캡슐
  g.save(); g.translate(cx, cy);
  g.beginPath(); g.arc(0, 0, R, Math.PI, 0); g.closePath(); g.fillStyle = COLS[col % 5]; g.fill();
  g.beginPath(); g.arc(0, 0, R, 0, Math.PI); g.closePath(); g.fillStyle = '#fffdf2'; g.fill();
  g.lineWidth = 10; g.strokeStyle = '#1b1340'; g.beginPath(); g.arc(0, 0, R - 5, 0, 6.2832); g.stroke(); g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.stroke();
  g.fillStyle = '#ffffffb3'; g.beginPath(); g.ellipse(-R * .42, -R * .52, R * .2, R * .11, -.6, 0, 6.2832); g.fill(); g.restore();
  const bx = 110, by = 790, bw = W - 220, bh = 330; // 결과 카드
  g.fillStyle = '#1b1340'; g.beginPath(); g.roundRect ? g.roundRect(bx, by + 12, bw, bh, 40) : g.rect(bx, by + 12, bw, bh); g.fill();
  g.fillStyle = '#fffdf2'; g.strokeStyle = '#1b1340'; g.lineWidth = 8; g.beginPath(); g.roundRect ? g.roundRect(bx, by, bw, bh, 40) : g.rect(bx, by, bw, bh); g.fill(); g.stroke();
  g.fillStyle = '#1b1340'; g.globalAlpha = .7; g.font = '44px Jua, sans-serif'; g.fillText(fit(`${subj(name)} 챙겨줄 사람`, 'Jua, sans-serif', bw - 80, 44, 24), W / 2, by + 85); g.globalAlpha = 1;
  g.fillStyle = '#ff5a8a'; g.strokeStyle = '#1b1340'; g.lineWidth = 10; fit(target, '"Black Han Sans", sans-serif', bw - 80, 130, 44);
  g.strokeText(target, W / 2, by + 215); g.fillText(target, W / 2, by + 215);
  g.fillStyle = '#1b1340'; g.fillText(fit(`${name}님은 ${target}님의 마니또`, 'Jua, sans-serif', W - 140, 54, 26), W / 2, by + bh + 80); // 누가 누구의 마니또인지 한눈에
  g.globalAlpha = .6; g.font = '36px Jua, sans-serif'; g.fillText('쉿! 마니또는 비밀이에요', W / 2, H - 64); g.globalAlpha = 1;
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  return new File([blob], 'manitto.png', { type: 'image/png' }); // 파일명 고정: 다운로드 폴더에 manitto.png 로 저장 (같은 이름이 있으면 브라우저가 manitto (1).png 로 자동 구분)
}
function triggerDownload(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// 스마트폰(안드로이드/iOS, 카카오톡 등 앱 내장 브라우저 포함): 파일 다운로드·공유가 막히거나 '지원하지 않는 형식'이 될 수 있어,
// 이미지를 화면에 직접 보여주고 길게 눌러 저장(어느 브라우저에서나 동작)하게 한다. 공유 시트는 보조 버튼.
function showImageViewer(file) {
  const url = URL.createObjectURL(file), d = document.createElement('div'); d.className = 'modal'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  d.innerHTML = `<div class="modal-box" style="max-height:94vh;overflow:auto;padding:16px"><p class="m" style="margin:0 0 10px"><b>이미지를 길게 눌러 \'사진에 저장\' / \'이미지 저장\'을 선택하세요</b></p>
    <img src="${url}" alt="마니또 결과 이미지" style="width:100%;max-height:60vh;object-fit:contain;border-radius:12px;-webkit-touch-callout:default;-webkit-user-select:auto;user-select:auto">
    ${canShare ? '<button class="btn sm" id="vsh" style="margin:12px 4px 0">공유로 저장</button>' : ''}<button class="btn sm alt" id="vdl" style="margin:12px 4px 0">다운로드</button><button class="btn sm alt" id="vcl" style="margin:12px 4px 0">닫기</button></div>`;
  document.body.appendChild(d);
  const close = () => { d.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  d.querySelector('#vcl').onclick = close;
  d.querySelector('#vdl').onclick = () => triggerDownload(file);
  const sh = d.querySelector('#vsh'); if (sh) sh.onclick = async () => { try { await navigator.share({ files: [file] }); } catch { } };
}
async function saveImageFile(file) {
  if (matchMedia('(pointer: coarse)').matches) { showImageViewer(file); return 'viewer'; }
  triggerDownload(file); // PC: 브라우저 기본 다운로드 폴더에 manitto.png
  return 'download';
}

const subj = n => { n = String(n || ''); const c = [...n].pop(), k = c ? c.charCodeAt(0) : 0; return k >= 0xAC00 && k <= 0xD7A3 ? n + ((k - 0xAC00) % 28 ? '이' : '가') : n + '님이'; }; // 주격 조사: 다솜이 / 영희가
let cleanup = () => { };
function route() {
  cleanup(); cleanup = () => { }; killG();
  const [, kind, a] = location.hash.split('/');
  if (kind === 'admin') return viewAdmin(a);
  if (kind === 'j') return viewJoin(a);
  viewHome();
}
addEventListener('hashchange', route);

/* ---------- 홈 ---------- */
function viewHome() {
  const rooms = store.keys().filter(k => k.startsWith('manitto:admin:')).map(k => ({ id: k.slice(14), ...store.get(k) }));
  $app.innerHTML = `<div class="cols"><div class="col-p">
    <h1>마니또 뽑기!</h1><p class="m" style="margin-top:14px">돌려서 뽑으면 내 마니또 대상이 나와요.<br>본인과 방장만 볼 수 있어요.</p>
    <div style="margin-top:24px"><input id="rn" placeholder="방 이름 (예: 3팀 송년회)" maxlength="30"></div>
    <div class="center"><button class="btn big" id="mk">방 만들기</button></div>
    ${rooms.length ? `<p class="m" style="margin:26px 0 8px">내가 만든 방</p>${rooms.map(r => `<div class="pill"><span class="nm">${esc(r.name)}</span><span style="white-space:nowrap"><a class="btn sm alt" href="#/admin/${r.id}" style="margin:0">열기</a> <button class="btn sm alt del" data-id="${r.id}" style="margin:0 0 0 6px">삭제</button></span></div>`).join('')}` : ''}
    </div><div class="col-m"><div id="mhost"></div></div></div>`;
  mount(['민지', '서준', '하윤', '도윤', '지우', '예은', '시우', '수아'], { max: 1.05 });
  document.querySelectorAll('.del').forEach(b => b.onclick = () => {
    if (!confirm('이 방을 삭제할까요? 배정 결과도 함께 지워지고, 접속 중인 참가자는 방에서 나가요.')) return;
    const hh = getHost(b.dataset.id);
    if (hh) { b.disabled = true; hostClose(hh, () => { if (!location.hash || location.hash === '#/') viewHome(); }); } // 접속 중인 참가자에게 알린 뒤 닫는다
    else { store.del('manitto:admin:' + b.dataset.id); viewHome(); }
  });
  const mk = () => {
    const name = $('rn').value.trim(); if (!name) { $('rn').focus(); return; }
    const id = hex(5); // 초대 링크용 방 ID
    store.set('manitto:admin:' + id, { name, participants: [], assignments: null });
    location.hash = '#/admin/' + id;
  };
  $('mk').onclick = mk; $('rn').onkeydown = e => { if (e.key === 'Enter') mk(); };
}

/* ---------- 방장 엔진: 화면(view)과 분리해, 탭이 열려 있는 동안 방별 연결(peer)을 계속 유지한다 ----------
   다른 방을 열거나 홈으로 가도 참가자 연결이 끊기지 않고, 방을 닫으면 peer 를 유지한 채 'gone' 으로만 응답한다. */
const hosts = new Map(); // roomId -> { id, key, room, online, peer, status, retry, closed, ui }
const hostSave = h => store.set(h.key, h.room);
const hostDone = h => !!h.room.assignments;
const hostPublicState = h => ({ t: 'state', room: h.room.name, list: h.room.participants.map(p => p.name), done: hostDone(h) });
const hostSend = (c, m) => { try { if (c.open) c.send(m); } catch { } };
const hostBroadcast = h => h.online.forEach((c, tok) => h.room.participants.some(p => p.token === tok) ? hostSend(c, hostPublicState(h)) : hostSend(c, { t: 'kicked' }));
function getHost(id) {
  const ex = hosts.get(id); if (ex) return ex.closed ? null : ex;
  const key = 'manitto:admin:' + id, room = store.get(key); if (!room) return null;
  const h = { id, key, room, online: new Map(), peer: null, status: '연결 중…', retry: null, closed: false, ui: null };
  hosts.set(id, h); hostStart(h); return h;
}
function hostStart(h) {
  clearTimeout(h.retry); try { h.peer && h.peer.destroy(); } catch { }
  const me = h.peer = new Peer(peerId(h.id), PEER_OPTS), ui = () => h.ui;
  me.on('open', () => { if (h.peer !== me) return; h.status = '🟢 방 열림 — 참가자 접속 가능'; ui() && ui().paintStatus(); });
  me.on('error', e => {
    if (h.peer !== me) return;
    // 참가자 한 명의 연결 실패(webrtc 등)로 방 전체를 끊지 않는다 — 치명적인 오류일 때만 다시 연다
    if (!FATAL_PEER_ERRORS.includes(e.type)) return;
    h.status = e.type === 'unavailable-id' ? '🟡 이전 연결이 정리되길 기다리는 중… (자동 재시도)' : '🔴 연결 오류: ' + e.type + ' (자동 재시도)';
    ui() && ui().paintStatus(); try { me.destroy(); } catch { } h.retry = setTimeout(() => hostStart(h), 4000);
  });
  me.on('close', () => { if (h.peer !== me) return; h.status = '🟡 방을 다시 여는 중…'; ui() && ui().paintStatus(); clearTimeout(h.retry); h.retry = setTimeout(() => hostStart(h), 2000); });
  me.on('disconnected', () => { if (h.peer !== me) return; h.status = '🟡 중계 서버 재연결 중…'; ui() && ui().paintStatus(); try { me.reconnect(); } catch { } });
  me.on('connection', conn => {
    let token = null;
    conn.on('error', () => { });
    if (h.closed) { conn.on('open', () => hostSend(conn, { t: 'gone' })); conn.on('data', () => hostSend(conn, { t: 'gone' })); return; }
    conn.on('data', m => {
      if (!m || typeof m.token !== 'string') return;
      if (m.t === 'hello') return hostSend(conn, { t: 'hi' }); // 방이 열려 있는지 확인(입장 전)
      if (m.t === 'ping') return hostSend(conn, { t: 'pong' });
      const room = h.room;
      if (m.t === 'join') {
        const name = String(m.name || '').trim().slice(0, 20);
        let p = room.participants.find(x => x.token === m.token);
        if (!p) {
          if (hostDone(h)) return hostSend(conn, { t: 'err', msg: '이미 배정이 끝난 방입니다.' });
          if (!name) return hostSend(conn, { t: 'err', msg: '이름을 입력하세요.' });
          if (room.participants.some(x => x.name === name)) return hostSend(conn, { t: 'err', msg: '이미 사용 중인 이름이에요.', retryName: true });
          p = { name, token: m.token, drawn: false }; room.participants.push(p); hostSave(h);
        }
        token = p.token; h.online.set(token, conn);
        hostSend(conn, hostPublicState(h)); ui() && ui().paintList(); hostBroadcast(h);
      } else if (m.t === 'draw') {
        const p = room.participants.find(x => x.token === m.token);
        if (!p || !hostDone(h) || !room.assignments[p.name]) return;
        if (!p.drawn) { p.drawn = true; hostSave(h); ui() && ui().paintList(); }
        hostSend(conn, { t: 'result', target: room.assignments[p.name] });
      }
    });
    conn.on('close', () => { if (token && h.online.get(token) === conn) h.online.delete(token); ui() && ui().paintList(); });
  });
}
function hostClose(h, after) { // 방 닫기: 참가자에게 closed 를 보내고, 도착할 시간을 준 뒤 정리. peer 는 destroy 하지 않고 유지 — 이후 접속자에게 'gone' 으로 응답
  h.online.forEach(c => hostSend(c, { t: 'closed' }));
  setTimeout(() => { h.closed = true; h.online.forEach(c => { try { c.close(); } catch { } }); h.online.clear(); store.del(h.key); after && after(); }, 600);
}
const hostWake = h => { if (!h.peer) return; if (h.peer.destroyed) hostStart(h); else if (h.peer.disconnected) { try { h.peer.reconnect(); } catch { } } }; // 절전/네트워크 전환 후 복구
const hostWakeAll = () => hosts.forEach(h => hostWake(h));
addEventListener('online', hostWakeAll); document.addEventListener('visibilitychange', () => { if (!document.hidden) hostWakeAll(); });

/* ---------- 방장(호스트) ---------- */
function viewAdmin(id) {
  const h = getHost(id);
  if (!h) { $app.innerHTML = '<h2 class="t">방을 찾을 수 없어요</h2><p class="m">이 브라우저에서 만든 방이 아닙니다.</p><a class="btn sm alt" href="#/">홈으로</a>'; return; }
  const room = h.room, online = h.online;
  const invite = `${location.origin}${location.pathname}#/j/${id}`;
  let reveal = false, dead = false, animating = false;
  const done = () => !!room.assignments;

  const paintStatus = () => { const e = $('st'); if (e) e.textContent = h.status; };
  const names = () => room.participants.map(p => p.name);
  function paintList() {
    const e = $('list'); if (!e || animating) return;
    if (G) G.setNames(names());
    const n = room.participants.length;
    const chip = (p, i) => done()
      ? `<div class="chip"><span class="nm">${esc(p.name)}</span><span class="${reveal ? '' : 'blur'}">→ <b class="tgt">${esc(room.assignments[p.name] || '')}</b></span>${p.drawn ? '<i class="ok">✓</i>' : ''}</div>`
      : `<div class="chip"><span class="dot ${p.token && online.has(p.token) ? 'on' : ''}"></span><span class="nm">${esc(p.name)}</span><button class="x rm" data-i="${i}" aria-label="${esc(p.name)} 삭제">×</button></div>`;
    e.innerHTML = `<h2 class="t" style="font-size:20px;margin:6px 0 10px">${done() ? '배정 결과' : '대기실'} · ${n}명</h2>` +
      (n ? `<div class="chips ${done() ? 'res' : ''}">${room.participants.map(chip).join('')}</div>` : '') +
      `<div class="center">${done()
        ? `<button id="rv" class="btn sm alt">${reveal ? '가리기' : '누가 누구의 마니또? (보기)'}</button> <button id="cr" class="btn sm alt">결과 복사</button> <button id="img" class="btn sm alt">관계도 이미지 저장</button> <button id="rs" class="btn sm alt">처음부터</button>`
        : `<button id="go" class="btn big" ${n < 3 ? 'disabled' : ''}>돌려서 배정하기!</button>`}</div>`;
    e.querySelectorAll('.rm').forEach(b => b.onclick = () => { room.participants.splice(+b.dataset.i, 1); hostSave(h); paintAll(); hostBroadcast(h); });
    if ($('rv')) $('rv').onclick = () => { reveal = !reveal; paintList(); };
    if ($('cr')) $('cr').onclick = ev => copy(`[${room.name}] 마니또 결과\n` + room.participants.map(p => `${p.name}님이 ${room.assignments[p.name]}님의 마니또`).join('\n'), ev.target);
    if ($('img')) $('img').onclick = async ev => { const b = ev.target; b.disabled = true; try { await saveCycleImage(room); } finally { b.disabled = false; } };
    if ($('rs')) $('rs').onclick = () => { if (confirm('배정을 지우고 대기실로 돌아갈까요?')) { room.assignments = null; room.participants.forEach(p => p.drawn = false); hostSave(h); reveal = false; paintAll(); hostBroadcast(h); } };
    if ($('go')) $('go').onclick = runDraw;
  }
  async function runDraw() {
    sfx.unlock(); sfx.coin();
    const order = shuffle(names()), as = {};
    order.forEach((n, i) => as[n] = order[(i + 1) % order.length]);
    room.assignments = as; room.participants.forEach(p => p.drawn = false); hostSave(h); hostBroadcast(h);
    animating = true; if ($('addbox')) $('addbox').remove();
    $('list').innerHTML = `<div class="status" id="ast"></div>`;
    await playShuffle($('ast'));
    animating = false; if (!dead && location.hash === '#/admin/' + id) paintAll();
  }
  function paintAll() {
    if (animating) return;
    $app.innerHTML = `<div class="cols admin ${done() ? 'nomach' : ''}">${done() ? '' : '<div class="col-m"><div id="mhost"></div></div>'}<div class="col-p">
      <div id="ahead"><div style="display:flex;justify-content:space-between;align-items:center"><a class="btn sm alt" href="#/" style="margin:0">← 홈</a><button class="btn sm alt" id="close" style="margin:0">방 닫기</button></div><h2 class="t" style="margin-top:6px">${esc(room.name)}</h2><p class="m" id="st">${esc(h.status)}</p>
      ${done() ? '' : `<div class="pill" style="margin-top:12px"><span class="nm" style="font-size:14px">${esc(invite)}</span><button class="btn sm" id="cpi" style="margin:0">초대 링크 복사</button></div>`}</div>
      <div id="abody">${done() ? '' : `<div id="addbox"><div style="display:flex;gap:8px"><input id="mn" placeholder="앱을 못 쓰는 사람 이름 직접 추가" maxlength="20"><button class="btn sm alt" id="addm" style="margin:0;flex:none">추가</button></div><p class="err" id="er"></p></div>`}
      <div id="list"></div></div></div></div>`;
    if ($('mhost')) mount(names(), { max: 1.1 }); // 배정 완료 후에는 머신 없이 결과 목록만
    $('close').onclick = () => {
      if (!confirm('방을 닫을까요? 참가자 접속이 끊기고, 아직 뽑지 않은 사람은 뽑을 수 없어요. 방과 결과가 이 브라우저에서 삭제됩니다.')) return;
      $('close').disabled = true; hostClose(h, () => { location.hash = '#/'; });
    };
    if (!done()) {
      $('cpi').onclick = e => copy(invite, e.target);
      const add = () => {
        const n = $('mn').value.trim(); if (!n) return;
        if (room.participants.some(p => p.name === n)) { $('er').textContent = '이미 있는 이름이에요.'; return; }
        room.participants.push({ name: n, token: null }); hostSave(h); $('mn').value = ''; $('er').textContent = ''; paintList(); hostBroadcast(h);
      };
      $('addm').onclick = add; $('mn').onkeydown = e => { if (e.key === 'Enter') add(); };
    }
    paintList();
  }
  const ui = { paintStatus, paintList }; h.ui = ui; // 이 화면이 열려 있는 동안만 연결 이벤트를 화면에 반영
  paintAll();
  cleanup = () => { dead = true; if (h.ui === ui) h.ui = null; }; // 화면을 떠나도 연결(peer)은 유지한다
}

/* ---------- 참가자 ---------- */
function viewJoin(id) {
  const key = 'manitto:user:' + id;
  let u = store.get(key), peer, conn, dead = false, retry, phase, prevDone = null, pending = null, shuffling = false;
  const stKey = 'manitto:state:' + id; // 마지막으로 받은 방 상태 — 새로고침 직후 방장 응답 전에도 참가자 목록을 바로 보여준다
  const cached = store.get(stKey) || {};
  const V = { room: cached.room || '마니또 방', list: Array.isArray(cached.list) ? cached.list : [], done: !!cached.done, err: '', conn: '연결 중…', col: null, rect: null };
  const saveU = () => store.set(key, u);
  const dropState = () => store.del(stKey);

  function setPhase(p) { if (p !== phase) window.scrollTo(0, 0); phase = p; render(); }
  function ensureStage() {
    if ($('mhost') && G && $('pbody')) return;
    $app.innerHTML = `<div class="solo center"><h2 class="t" id="ptitle"></h2><p class="m" id="psub"></p><div id="mhost" style="display:flex;justify-content:center;margin-top:8px"></div><div id="pbody"></div></div>`;
    mount(V.list, { hf: .6, max: 1.05, hideNames: V.done });
  }
  function render() {
    if (phase === 'capsule' || phase === 'opened') return showReveal(phase === 'opened');
    ensureStage(); const T = $('ptitle'), S = $('psub'), B = $('pbody'); if (G) G.setNames(V.list);
    B.style.order = phase === 'name' ? -1 : 0; // 이름 입력 때는 입력창을 머신 위로 (모바일에서 안 가려지게)
    if (phase === 'name') {
      T.textContent = '마니또 뽑기!'; S.textContent = V.room;
      B.innerHTML = `<div style="margin-top:20px"><input id="nm" placeholder="내 이름" maxlength="20"></div><p class="err">${esc(V.err)}</p><button class="btn big" id="en">입장하기</button>`;
      const go = () => { const n = $('nm').value.trim(); if (!n) return; sfx.unlock(); sfx.coin(); u = { name: n, token: hex(16), result: null, opened: false }; saveU(); V.err = ''; dead = false; attempt = 0; setPhase('wait');
        if (conn && conn.open) { V.conn = '입장 중…'; try { conn.send({ t: 'join', name: u.name, token: u.token }); } catch { connect(); } } // 미리 맺어 둔 연결로 바로 입장
        else if (!peer) connect(); /* 연결 중이면 열리는 즉시 join 이 전송된다 */ };
      $('en').onclick = go; $('nm').onkeydown = e => { if (e.key === 'Enter') go(); };
    } else if (phase === 'wait') {
      T.textContent = '대기 중이에요'; S.textContent = `${V.room} · ${u.name}님, 환영해요!`;
      B.innerHTML = `<div class="row">${V.list.map(n => `<span class="badge ${n === u.name ? 'me' : ''}">${esc(n)}</span>`).join('')}</div>
        <p class="m" style="margin-top:14px">${esc(V.conn)}</p><p class="err">${esc(V.err)}</p>`;
    } else if (phase === 'shuffle') {
      T.textContent = '쾅쾅 섞는 중!'; S.textContent = '';
      B.innerHTML = `<div class="status" id="ast"></div>`;
      if (!shuffling) { shuffling = true; playShuffle($('ast')).then(() => { shuffling = false; if (phase === 'shuffle' && !dead) setPhase('ready'); }); }
    } else if (phase === 'ready') {
      T.textContent = '내 차례예요!'; S.textContent = '손잡이를 직접 돌려 캡슐을 뽑아보세요';
      B.innerHTML = `<button class="btn big" id="spin">돌려서 뽑기!</button><p class="err">${esc(V.err)}</p>`;
      G.leds(''); G.enableKnob(onKnob);
      $('spin').onclick = () => { if (G.busy || !G.ready) return; sfx.unlock(); G.autoTurn(360, 900).then(() => G.complete()); };
    }
  }
  async function onKnob() {
    V.err = ''; let tm;
    const got = new Promise(res => { pending = { res }; });
    const timeout = new Promise((_, rej) => { tm = setTimeout(() => rej(new Error('방장과 연결되지 않았어요. 잠시 후 다시 시도해주세요.')), 9000); });
    try { conn.send({ t: 'draw', token: u.token }); } catch { }
    try {
      const [info] = await Promise.all([G.dispense(), Promise.race([got, timeout])]);
      V.col = info ? info.col : rnd(5); u.col = V.col; saveU(); // 실제로 빠져나온 캡슐의 색을 그대로 유지 V.rect = info && info.el ? info.el.getBoundingClientRect() : null;
      await sleep(300); setPhase('capsule');
    } catch (e) { V.err = e.message; setPhase('ready'); }
    clearTimeout(tm); pending = null;
  }

  /* 캡슐 열기(잡아당기기/탭) → 카드 → 복권처럼 긁어서 이름 확인 */
  function showReveal(still) {
    killG(); const col = V.col ?? u.col ?? colOf(u.result || u.name), target = u.result || '', rv = !!u.revealed;
    const fs = Math.max(24, Math.min(56, Math.floor(240 / Math.max(1, [...target].length))));
    $app.innerHTML = `<div class="reveal" id="rvp"><div class="rv-dim"></div><p class="m" id="rt">${esc(u.name)}님의 캡슐이 나왔어요</p>
      <div class="rv-stage ${still ? 'open' : ''}" id="rs"><div class="rv-glow"></div><div class="rv-flash"></div><div class="rv-shadow"></div>
      <div class="rv-cap c${col} ${still ? 'still open' : ''} ${rv ? 'revealed' : ''}" id="rc" style="--c:${COLS[col]}"><div class="rh bot"></div><div class="seam"></div>
      <div class="card"><div class="card-in"><small>${esc(subj(u.name))} 챙겨줄 사람</small><div class="scr"><b style="font-size:${fs}px">${[...target].map((ch, i) => `<span style="--i:${i}">${esc(ch)}</span>`).join('')}</b>${rv ? '' : '<canvas id="foil"></canvas>'}</div></div></div><div class="rh top"></div></div></div>
      <div class="status" id="hint" style="font-size:22px">${still ? (rv ? '' : '카드를 긁어서 이름을 확인하세요!') : '캡슐을 잡아당기거나 톡 눌러보세요'}</div>
      <button class="btn sm alt" id="skip" style="display:none">한 번에 보기</button>
      <button class="btn sm" id="save" style="display:none">이미지 저장</button></div>`;
    if (still) { if (!rv) { initFoil(); $('skip').style.display = ''; } else showSave(); return; }
    initFoil(); // 코팅은 캡슐이 열리기 전에 미리 덮어둔다 (카드가 나타나는 순간에도 이름이 안 보이게)
    const el = $('rc'), top = el.querySelector('.top'), bot = el.querySelector('.bot'), seam = el.querySelector('.seam');
    if (V.rect) { // 배출구에서 나온 캡슐이 커지며 가운데로 (FLIP)
      const r = el.getBoundingClientRect(), f = V.rect;
      el.animate([{ transform: `translate(${f.left + f.width / 2 - (r.left + r.width / 2)}px,${f.top + f.height / 2 - (r.top + r.height / 2)}px) scale(${f.width / r.width})` }, { transform: 'none' }], { duration: 850, easing: 'cubic-bezier(.2,1.25,.3,1)' });
      V.rect = null;
    } else el.classList.add('drop');
    let d = null;
    const reset = () => { [top, bot, el].forEach(x => { x.style.transition = ''; x.style.transform = ''; }); seam.style.opacity = ''; };
    el.onpointerdown = e => { sfx.unlock(); el.setPointerCapture(e.pointerId); d = { x: e.clientX, y: e.clientY, m: 0, tick: 0 }; el.classList.add('grabbing'); };
    el.onpointermove = e => {
      if (!d) return; const m = Math.hypot(e.clientX - d.x, e.clientY - d.y); d.m = m; const p = Math.min(m, 90);
      top.style.transition = bot.style.transition = 'none'; top.style.transform = `translate(${-p * .22}px,${-p * .9}px) rotate(${-p * .16}deg)`; bot.style.transform = `translateY(${p * .35}px)`;
      el.style.transform = `translateX(${rf() * Math.min(m, 40) * .22}px)`; seam.style.opacity = Math.min(1, p / 50);
      if (m - d.tick > 18) { d.tick = m; sfx.tick(); try { navigator.vibrate && navigator.vibrate(6); } catch { } }
      if (m >= 90) { d = null; el.classList.remove('grabbing'); reset(); openCap(); }
    };
    el.onpointerup = el.onpointercancel = () => {
      if (!d) return; const m = d.m; d = null; el.classList.remove('grabbing'); reset();
      if (m < 8) { el.classList.add('wiggle', 'shiver'); sfx.rattle(); setTimeout(() => { el.classList.remove('wiggle', 'shiver'); openCap(); }, 560); }
    };
  }
  function openCap() {
    const el = $('rc'); if (!el || el.classList.contains('open')) return;
    el.classList.remove('drop', 'wiggle', 'shiver'); el.onpointerdown = el.onpointermove = el.onpointerup = el.onpointercancel = null; sfx.crack(); try { navigator.vibrate && navigator.vibrate(30); } catch { }
    el.classList.add('open'); $('rs').classList.add('open');
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    setTimeout(() => { sfx.pop(); confetti(cx, cy, null, 46); rings(cx, cy); try { navigator.vibrate && navigator.vibrate([40, 30, 60]); } catch { } $('hint').textContent = '카드를 손가락으로 긁어보세요!'; }, 160);
    setTimeout(() => { const sk = $('skip'); if (sk && !u.revealed) sk.style.display = ''; }, 1300);
    u.opened = true; saveU(); phase = 'opened';
  }
  /* 복권 긁기: 은박 코팅 캔버스를 지워 가며 이름을 드러낸다 */
  function initFoil() {
    const cv = $('foil'); if (!cv || cv.dataset.on) return; cv.dataset.on = 1;
    const w = cv.parentElement.offsetWidth, h = cv.parentElement.offsetHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#aeb4c6'); gr.addColorStop(.3, '#f4f6fb'); gr.addColorStop(.62, '#b9bfd2'); gr.addColorStop(1, '#eceff7'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.globalAlpha = .28; g.strokeStyle = '#fff'; g.lineWidth = 2; for (let x = -h; x < w; x += 11) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.stroke(); } g.globalAlpha = 1;
    for (let i = 0; i < 110; i++) { g.fillStyle = `rgba(255,255,255,${.3 + rnd(60) / 100})`; g.fillRect(rnd(w), rnd(h), 1 + rnd(2), 1 + rnd(2)); }
    g.lineWidth = 3; g.strokeStyle = '#1b134033'; g.strokeRect(1.5, 1.5, w - 3, h - 3);
    let touched = false; const T = '여기를 긁어보세요!', FONT = '900 25px "Noto Sans KR", "Malgun Gothic", sans-serif';
    const label = () => { if (touched) return; g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONT; g.fillStyle = '#ffffffb0'; g.fillText(T, w / 2 + 1, h / 2 + 2); g.fillStyle = '#7b839a'; g.fillText(T, w / 2, h / 2); g.restore(); };
    (document.fonts ? document.fonts.load(FONT, T).catch(() => { }) : Promise.resolve()).then(label); // 한글 전체 글리프가 있는 글꼴을 로드한 뒤 그린다
    $('skip').onclick = () => finish();
    let down = false, last = null, tS = 0, tV = 0, tC = 0, done = false;
    const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (w / r.width), y: (e.clientY - r.top) * (h / r.height) }; };
    const stroke = (a, b) => { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; g.globalAlpha = 1; g.lineWidth = 34; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.globalCompositeOperation = 'source-over'; };
    const check = () => {
      if (done) return; const dd = g.getImageData(0, 0, cv.width, cv.height).data; let c = 0, n = 0;
      for (let i = 3; i < dd.length; i += 64) { n++; if (dd[i] < 40) c++; }
      if (c / n > .5) finish();
    };
    const finish = () => { if (done) return; done = true; cv.onpointerdown = cv.onpointermove = null; revealName(); };
    cv.onpointerdown = e => { touched = true; sfx.unlock(); cv.setPointerCapture(e.pointerId); down = true; last = pt(e); stroke(last, last); sfx.scratch(); };
    cv.onpointermove = e => {
      if (!down) return; const p = pt(e); stroke(last, p); last = p; const t = performance.now();
      if (t - tS > 45) { tS = t; sfx.scratch(); } if (t - tV > 140) { tV = t; try { navigator.vibrate && navigator.vibrate(3); } catch { } } if (t - tC > 130) { tC = t; check(); }
    };
    cv.onpointerup = cv.onpointercancel = () => { down = false; check(); };
  }
  function showSave() { // 이름을 확인한 뒤에만 노출. 이미지는 미리 만들어 둬야 iOS 에서 탭 직후 공유 시트가 막히지 않는다
    const b = $('save'); if (!b) return; const target = u.result || '', col = V.col ?? u.col ?? colOf(u.result || u.name);
    const ready = renderResultImage(u.name, target, col, V.room); ready.catch(() => { });
    b.style.display = '';
    b.onclick = async () => {
      if (b.disabled) return; b.disabled = true; const o = b.textContent;
      try { const r = await saveImageFile(await ready); if (r === 'viewer') b.textContent = '이미지를 열었어요'; else if (r === 'download') b.textContent = '저장됐어요!'; setTimeout(() => { b.textContent = o; b.disabled = false; }, 1600); }
      catch { b.textContent = '저장에 실패했어요'; setTimeout(() => { b.textContent = o; b.disabled = false; }, 1600); }
    };
  }
  function revealName() {
    const el = $('rc'); if (!el || el.classList.contains('revealed')) return;
    el.classList.add('revealed'); $('skip').style.display = 'none'; u.revealed = true; saveU(); showSave();
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    sfx.pop(); setTimeout(() => sfx.chime(), 120); confetti(cx, cy); rings(cx, cy); try { navigator.vibrate && navigator.vibrate([40, 30, 90]); } catch { }
    $('hint').textContent = '';
  }

  function onState(m) {
    V.room = m.room; V.list = m.list; V.err = ''; V.done = m.done; store.set(stKey, { room: m.room, list: m.list, done: m.done });
    const was = prevDone; prevDone = m.done;
    if (!m.done) {
      if (G) G.hideNames(false);
      if (u.result || u.opened) { u.result = null; u.opened = false; u.revealed = false; u.col = null; saveU(); }
      if (phase !== 'wait') setPhase('wait'); else render();
    } else if (u.opened) { if (phase !== 'opened') setPhase('opened'); }
    else if (['shuffle', 'ready', 'capsule'].includes(phase)) { /* 진행 중 화면 유지 */ }
    else if (was === false) setPhase('shuffle');
    else setPhase(u.result ? 'capsule' : 'ready');
  }

  /* 연결 관리: 페이지가 열리면 이름 입력 전에 미리 연결해 두고(입장은 그 연결로 바로), 세대(gen)로 이전 연결의 콜백을 무시하며,
     타임아웃·하트비트·지수 백오프로 스스로 복구한다. 404 는 방장이 'gone' 이라고 답하거나 peer-unavailable 이 연속될 때만 — 타임아웃은 근거가 아니다. */
  let gen = 0, attempt = 0, alive = false, joined = false, unavail = 0, connTimer, hb, lastRx = 0, connStart = 0;
  const teardown = () => { clearTimeout(connTimer); clearInterval(hb); gen++; alive = joined = false; try { conn && conn.close(); } catch { } try { peer && peer.destroy(); } catch { } conn = peer = null; };
  function notFound() {
    dead = true; teardown(); clearTimeout(retry); killG(); phase = 'notfound'; window.scrollTo(0, 0);
    $app.innerHTML = `<div class="solo center"><p class="m" style="font-size:22px">404</p><h2 class="t">방을 찾을 수 없어요</h2><p class="m" style="margin-top:10px">닫혔거나 존재하지 않는 방이에요.<br>방장에게 새 초대 링크를 받아 주세요.</p><a class="btn" href="#/">홈으로</a> <button class="btn alt" id="rechk">다시 확인</button></div>`;
    $('rechk').onclick = () => { dead = false; attempt = 0; unavail = 0; setPhase('name'); connect(); };
  }
  function closedByHost() {
    dead = true; teardown(); clearTimeout(retry); dropState();
    if (!u) return notFound();
    if (!u.opened) store.del(key); /* 이미 연 결과는 보존 */
    location.hash = '#/'; notice('방이 닫혔어요', '방장이 방을 닫아서 방에서 나왔어요. 타이틀 화면으로 돌아갑니다.');
  }
  function fail(reason, my, kind) {
    if (dead || my !== gen) return;
    if (kind === 'unavailable' && !u && ++unavail >= 3) return notFound(); // 아직 입장 전이고 방장이 계속 없음
    teardown(); attempt++;
    const wait = kind === 'unavailable' && !u ? 4500 /* PeerJS 서버는 같은 대상에 4초 미만 간격으로 다시 연결하면 응답하지 않는다 */ : Math.min(Math.round(1500 * 1.6 ** (attempt - 1)), 10000);
    const hint = attempt >= 3 ? ' · 계속 안 되면 Wi-Fi ↔ 모바일 데이터를 바꿔 보세요' : '';
    V.conn = `🟡 ${reason} — ${Math.round(wait / 1000)}초 뒤 다시 시도해요 (${attempt}회)${hint}`; if (phase === 'wait') render();
    clearTimeout(retry); retry = setTimeout(connect, wait);
  }
  function onMsg(m, my) {
    if (!m || my !== gen) return; lastRx = Date.now(); clearTimeout(connTimer); attempt = 0;
    if (m.t === 'gone') return closedByHost();
    if (!alive) { alive = true; unavail = 0; hb = setInterval(() => { // 하트비트: 방장 응답이 끊기면 재연결
      if (my !== gen) return; if (Date.now() - lastRx > 25000) return fail('방장 응답이 없어요', my);
      try { conn && conn.open && conn.send({ t: 'ping', token: u ? u.token : 'anon' }); } catch { }
    }, 8000); }
    if (m.t === 'hi') { V.conn = '🟢 연결됨'; if (phase === 'wait') render(); }
    else if (m.t === 'state') { joined = true; V.conn = '🟢 연결됨'; onState(m); }
    else if (m.t === 'result') { u.result = m.target; saveU(); if (pending) pending.res(); }
    else if (m.t === 'err') { V.err = m.msg; if (m.retryName) { u = null; store.del(key); dead = true; teardown(); setPhase('name'); return; } if (phase === 'wait') render(); }
    else if (m.t === 'closed') closedByHost();
    else if (m.t === 'kicked') { u = null; store.del(key); dropState(); dead = true; teardown(); V.err = '방장이 방에서 내보냈어요.'; setPhase('name'); }
  }
  function connect() {
    if (dead) return; clearTimeout(retry); teardown(); const my = gen;
    if (!/^[0-9a-f]{10}$/.test(id || '')) return notFound();
    V.conn = attempt ? `방장에게 다시 연결 중… (${attempt}회째)` : '방장에게 연결 중…'; if (phase === 'wait') render();
    connStart = Date.now(); const pr = peer = new Peer(PEER_OPTS);
    connTimer = setTimeout(() => fail('방장과 연결되지 않았어요(네트워크가 막혀 있을 수 있어요)', my, 'timeout'), 15000);
    pr.on('open', () => {
      if (my !== gen) return;
      const c = conn = pr.connect(peerId(id), { reliable: true });
      try { const pc = c.peerConnection; if (pc) pc.addEventListener('iceconnectionstatechange', () => { if (pc.iceConnectionState === 'failed') fail('직접 연결에 실패했어요', my, 'ice'); }); } catch { }
      // 이름을 이미 입력했으면 바로 입장(join), 아니면 방이 열려 있는지만 확인(hello) — 이후 이름을 입력하면 이 연결로 바로 join 한다
      c.on('open', () => { if (my !== gen) return; c.send(u ? { t: 'join', name: u.name, token: u.token } : { t: 'hello', token: 'anon' }); });
      c.on('data', m => onMsg(m, my));
      // 없는 피어에 연결하면 연결의 close 와 peer 의 peer-unavailable 이 거의 동시에 오므로, 일반 실패는 잠깐 늦춰 peer-unavailable 이 먼저 처리되게 한다
      c.on('close', () => setTimeout(() => fail('방장과 연결이 끊겼어요', my, 'close'), 400));
      c.on('error', () => setTimeout(() => fail('연결 오류', my, 'error'), 400));
    });
    pr.on('disconnected', () => { if (my === gen && !pr.destroyed) { try { pr.reconnect(); } catch { } } });
    pr.on('error', e => fail(e.type === 'peer-unavailable' ? '방장이 아직 방을 열지 않았어요' : '연결 오류: ' + e.type, my, e.type === 'peer-unavailable' ? 'unavailable' : 'error'));
  }
  const wake = () => { // 절전·네트워크 전환 후 돌아오면 바로 확인
    if (dead) return;
    if (!alive) { if (!peer || Date.now() - connStart > 5000) { attempt = 0; connect(); } }
    else { try { conn && conn.open ? conn.send({ t: 'ping', token: u ? u.token : 'anon' }) : fail('연결이 끊겼어요', gen, 'close'); } catch { fail('연결이 끊겼어요', gen, 'close'); } }
  };
  const onVis = () => { if (!document.hidden) wake(); };
  addEventListener('online', wake); document.addEventListener('visibilitychange', onVis);

  if (!u) { setPhase('name'); connect(); } // 이름 입력 화면을 바로 보여주고, 그동안 방장 연결을 미리 맺는다
  else { if (u.opened) setPhase('opened'); else { setPhase('wait'); } connect(); }
  cleanup = () => { dead = true; clearTimeout(retry); removeEventListener('online', wake); document.removeEventListener('visibilitychange', onVis); teardown(); };
}

// 이 탭에 저장된 방은 화면과 상관없이 열어 둔다 (홈에 있어도, 다른 방을 보고 있어도 참가자가 접속 가능)
store.keys().filter(k => k.startsWith('manitto:admin:')).forEach(k => getHost(k.slice('manitto:admin:'.length)));
route();
