# 마니또 앱

서버 코드 없는 정적 웹앱. Vercel에 정적 배포 (`vercel --prod`, 빌드 설정 없음, 루트가 이 폴더).

## 파일
- `index.html` — 마크업 (PeerJS를 unpkg CDN에서 로드)
- `style.css` — 스타일
- `app.js` — 앱 로직 (해시 라우팅, PeerJS 호스트/클라이언트, localStorage, 결과 공개 화면)
- `gacha.js` — 뽑기 머신(캔버스 캡슐 물리, 손잡이 드래그, 배출구), WebAudio 효과음(`sfx`), 진동
- `design/` — 디자인 시안 3종(참고용, 배포 불필요)

## 핵심 설계
- 방장 브라우저가 WebRTC 호스트: PeerJS id `manitto-<roomId>`. 중계(시그널링)만 PeerJS 공용 클라우드 사용, 데이터는 P2P DataChannel(암호화).
- 방 ID = 랜덤 hex(5바이트). 참가자는 초대 링크(`#/j/<방ID>`)로만 입장 (접속 코드 방식은 쓰지 않음).
- 참가자: `#/j/<roomId>` 링크 → 이름 입력 → 호스트에 `join{name, token}` → 대기실 실시간 목록.
- 배정은 호스트가 수행(Fisher-Yates + 단일 순환 → 자기 자신 배정 불가). 각 참가자에게는 자기 연결로 자기 대상만 전송. 방장은 전체 열람.
- 참가자 신원 = localStorage의 토큰. 결과도 localStorage에 저장되어 재접속/호스트 오프라인 후에도 열람 가능.
- 방장 상태는 `manitto:admin:<roomId>`에 저장 → 새로고침해도 같은 방 복구. 방장 탭이 열려 있어야 신규 접속 가능.

## 규칙
- 빌드/번들러 없이 순수 HTML/CSS/JS 유지. 사용자 입력은 항상 `esc()`로 이스케이프.
- 배정(섞기) 난수는 `crypto.getRandomValues`만 사용. (효과음 노이즈에만 Math.random 허용)
- UI 문구는 한국어.
- 배정 후 대상 이름은 참가자가 손잡이를 돌려 `draw`를 요청할 때만 호스트가 전송 (뽑기 전에는 참가자 브라우저에 없음).
- 반응형: 머신은 고정 논리 크기(340x650)를 화면에 맞춰 scale. PC(>=900px)는 2단, 모바일은 1단.
