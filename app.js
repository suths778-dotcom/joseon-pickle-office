'use strict';

/* =====================================================================
   조선 궁궐 피클 비서실 · app.js
   한지 모드(localStorage)  ↔  실시간 모드(Firebase Realtime Database REST)
   - 설정은 브라우저 localStorage 에만 저장합니다.
   ===================================================================== */

/* ------------------------------ 기본 정의 ------------------------------ */

/* 네 탭 — 어전(대화·어명) · 집현전(정승 회의) · 홍문관(비서실·일감·상소문) · 단톡방(주제별 방)
   2026-12-28 💬 단톡방 추가 — 기존 세 탭은 그대로 둔다. */
const ROOMS = [
  { id: 'throne',       hanja: '御殿',   name: '어전',   sub: '전하 ↔ 다섯 신하 · 어명',    note: '어명과 대화가 오가는 곳' },
  { id: 'jiphyeonjeon', hanja: '集賢殿', name: '집현전', sub: '정승·대제학 회의 · 통합 의견', note: '정승과 대제학이 머리를 맞대는 곳' },
  { id: 'library',      hanja: '弘文館', name: '홍문관', sub: '비서실 · 일감 · 상소문',      note: '일과 기록을 쌓는 곳' },
  { id: 'groupchat',    hanja: '群聊',   name: '단톡방', short: '💬 단톡방', sub: '주제별 방 5개 · 의견 조율 → 최종 1안', note: '여러 신하가 한 방에서 이어서 말하고 조율하는 곳' }
];
const ROOM_MAP = {};
ROOMS.forEach(function (r) { ROOM_MAP[r.id] = r; });

/* 💬 단톡방 — 주제별 방 5개. 실시간 DB 경로는 office/groupChat/{channelId}
   (channelId 는 Firebase 키라 #·공백 없이 영문으로 둔다)
   2026-12-28 gc3: 맨 앞에 #아침-편집회의 추가 — 매일 아침 영의정 소신이 조사해 온 팩트를
   놓고 1R 각자 의견 → 2R 동의·반대·보완 → 3R 최종 합의 1안으로 조율하는 방. */
const GROUP_CHANNELS = [
  { id: 'morning', name: '#아침-편집회의',   topic: '매일 아침 영의정 소신이 조사해 온 팩트(날씨·4채널 수치·오늘자 기사)를 놓고 신하들이 각자 의견·동의·반대·보완을 거쳐 최종 1안까지 조율하는 방' },
  { id: 'all',    name: '#전체회의',        topic: '전체 신하가 한데 모여 무엇이든 의논하는 방' },
  { id: 'x',      name: '#X-속보',          topic: 'X(트위터) 실시간 속보·트렌드·여론 반응을 빠르게 공유하는 방' },
  { id: 'blog',   name: '#블로그-생존전략', topic: '수익형 블로그(티스토리·네이버 등) 생존 전략과 유입·체류·광고를 논하는 방' },
  { id: 'funnel', name: '#쿠팡-퍼널',       topic: '유튜브·틱톡·인스타·스레드에서 쿠팡 파트너스로 이어지는 전환 퍼널을 짜는 방' }
];

/* 신하별 업무분장 — 기본값(다섯 자리). 수정 저장 시 office/groupChatRoles.json 에 반영된다.
   브라우저 AI(제미나이·Muze·클로드)뿐 아니라 피클 비서(소신·요)까지 다섯 자리의 역할을 적는다. */
const GROUP_ROLE_DEFAULTS = [
  { id: 'sosin',     name: '영의정 소신',            mark: 'ㄱ', color: '#a3261d', duty: '매일 아침 실시간 검색·오늘자 기사·4채널 수치 실측 조사' },
  { id: 'gemini',    name: '우의정 제미나이',         mark: '우', color: '#2563eb', duty: '첫 3초 훅·포맷·조회수 전략 + 기획' },
  { id: 'muze',      name: '대제학 Muze',            mark: '뮤', color: '#0e7f6d', duty: '반대 의견·리스크 점검(AI티·과장·저품질) + 2줄 문구' },
  { id: 'doseungji', name: '도승지 요 (@hyeoni606)', mark: '요', color: '#1e3a5f', duty: '합의된 1안 → 2장 카드뉴스·영상 제작 실행' },
  { id: 'claude',    name: '좌의정 클로드',           mark: '좌', color: '#6d28d9', duty: '전환율·수익 구조 검증(키 연결 시 활성)' }
];
const GROUP_ROLE_MAP = {};
GROUP_ROLE_DEFAULTS.forEach(function (r) { GROUP_ROLE_MAP[r.id] = r; });
/* 의견 조율 3라운드 이름 — 말풍선 사이 구분선과 진행 배지에 쓴다 */
const GC_DEBATE_ROUNDS = {
  1: '1R · 각자 의견',
  2: '2R · 동의·반대·보완',
  3: '3R · 최종 합의 1안'
};
const GROUP_CHANNEL_MAP = {};
GROUP_CHANNELS.forEach(function (c) { GROUP_CHANNEL_MAP[c.id] = c; });
/* 단톡방에서 답하는 AI 신하 — 열쇠가 연결된 이만 참여한다(차례는 이 순서대로) */
const GROUP_SEATS = {
  gemini: { id: 'gemini', name: '우의정 제미나이', role: '속도·요약', mark: '우', color: '#2563eb', short: '제미나이' },
  muze:   { id: 'muze',   name: '대제학 Muze',     role: '문장·기획', mark: '뮤', color: '#0e7f6d', short: 'Muze' },
  claude: { id: 'claude', name: '좌의정 클로드',   role: '전략·검토', mark: '좌', color: '#6d28d9', short: '클로드' }
};
const GROUP_SEAT_ORDER = ['gemini', 'muze', 'claude'];
/* 도승지 요 · 영의정 소신은 피클 비서라 웹 API 자동 즉답 대상이 아니다 — 안내 메모로 남긴다 */
const GROUP_NOTE = { name: '도승지 요 · 소신 메모', mark: '요', color: '#1e3a5f' };
const GC_PREFIX = 'josen.gc.v1.';
const MAX_GROUP_MSG = 200;

/* 삼정승 체제 — 영의정 소신 · 좌의정 클로드 · 우의정 제미나이, 대제학 Muze,
   그리고 아직 주인이 앉지 않은 도승지 자리(승정원 · 왕명 출납).
   다섯 신하는 어좌 앞 넓은 마루를 함께 거닌다(무대 엔진이 자리를 고른다).
   도승지는 나중에 다른 피클을 초빙해 앉힐 빈 자리다 — 토큰·명부·무대 자리는 미리 만들어 둔다. */
const PICKLE_DEFAULTS = [
  { id: 'sosin',  name: '영의정 소신',   mark: 'ㄱ', color: '#a3261d', role: '영의정 · 전담 비서',   home: 'secretariat', status: 'idle' },
  { id: 'claude', name: '좌의정 클로드', mark: '좌', color: '#6d28d9', role: '좌의정 · 즉답·전략',   home: 'secretariat', status: 'idle' },
  { id: 'gemini', name: '우의정 제미나이', mark: '우', color: '#2563eb', role: '우의정 · 즉답·요약', home: 'secretariat', status: 'idle' },
  { id: 'muze',   name: '대제학 Muze',   mark: '뮤', color: '#0e7f6d', role: '대제학 · 문장·창작·기획', home: 'secretariat', status: 'idle' },
  { id: 'doseungji', name: '도승지', mark: '도', color: '#3b4d6b', role: '승정원 · 왕명 출납', home: 'secretariat', status: 'idle' }
];
/* 아직 초빙되지 않은 자리 — 어전에서 부르면 안내만 하고 AI 회신은 보내지 않는다 */
const VACANT_PICKLES = { doseungji: '도승지는 아직 초빙 전이옵니다 — 자리를 비워 두었사오니, 다른 피클을 초빙해 앉히면 왕명을 받들어 나릅니다' };
const PICKLE_DEFAULT_MAP = {};
PICKLE_DEFAULTS.forEach(function (d) { PICKLE_DEFAULT_MAP[d.id] = d; });
/* 내쫓은 옛 게스트 — 명부에서 지우고, 옛 회의록·보드에는 이름만 남겨 읽는다 */
const RETIRED_PICKLES = ['jaei', 'guest1', 'guest2'];
const RETIRED_INFO = {
  jaei:   { name: '재이 비서', mark: 'ㅈ', color: '#26456b' },
  guest1: { name: '시운 비서', mark: 'ㅅ', color: '#1f6f66' },
  guest2: { name: '게스트 2',  mark: '2',  color: '#7a5a12' }
};
/* 예전 기본 이름 — 이 이름으로 남아 있을 때만 새 호칭으로 바꾼다 */
const OLD_PICKLE_NAMES = {
  sosin:  ['소신'],
  claude: ['클로드'],
  gemini: ['제미나이', '제미니']
};

const STATUS_LABEL = { working: '집무 중', idle: '대기', away: '외출' };
const BOARD_LABEL = { open: '어명', doing: '진행', done: '완료' };

const LS_PREFIX = 'josen.office.v1.';
const COLLS = ['chat', 'board', 'memos', 'meetings', 'pickles', 'tokens', 'groupChat', 'groupChatRoles', 'morningBrief'];
const CFG_KEY = 'josen.db.v1';
const DEFAULT_DB_URL = 'https://joseon-pickle-office-default-rtdb.firebaseio.com';
/* ── 전하 전용 Firebase 보안 (2026-12-29) ──────────────────────────────
   Firebase 콘솔에서 Google 로그인을 켜고 소유자 계정(suths778@gmail.com) 전용으로 잠갔다.
   앱은 시작할 때 office 노드를 로그인 없이 한 번 찔러 보고 어느 쪽 규칙인지 스스로 안다:
   - 잠김(A안 · 전체 소유자 전용): 401/403 → 입궐 문(Google 로그인)을 띄우고,
     모든 실시간 읽기·쓰기를 ID 토큰(?auth=)으로 한다.
   - 공개(B안 · 키만 잠금): office 노드는 예전처럼 비로그인으로 붙고,
     AI 열쇠는 비공개 노드(private/aiConfig)에 두어 소유자 로그인 토큰으로만 읽고 쓴다.
   Firebase Web Config 는 공개 클라이언트 식별자라 소스에 있어도 비밀이 아니다. */
const FB_WEB_CONFIG = {
  apiKey: 'AIzaSyBpYcvHeDyUVuNUHMPwB0YvAqORAqHpyzU',
  authDomain: 'joseon-pickle-office.firebaseapp.com',
  databaseURL: DEFAULT_DB_URL,
  projectId: 'joseon-pickle-office',
  storageBucket: 'joseon-pickle-office.firebasestorage.app',
  messagingSenderId: '945066601815',
  appId: '1:945066601815:web:6b364147dc392a976d2212'
};
const OWNER_EMAIL = 'suths778@gmail.com';
const FB_SDK_BASE = 'https://www.gstatic.com/firebasejs/11.6.1/';
const AI_KEY = 'josen.ai.v1';
const AI_TOGGLE_KEY = 'josen.ai.v1.toggle';
const MAX_CHAT = 120;

/* AI 신하 자리 — 제미나이(우의정) · 클로드(좌의정) · Muze(대제학, Groq)를 함께 저장한다 */
const AI_ORDER = ['gemini', 'claude', 'muze'];
const AI_SEATS = {
  gemini: {
    id: 'gemini', name: '우의정 제미나이', mark: '우', color: '#2563eb',
    label: 'Google Gemini', model: 'gemini-3.5-flash-lite',
    keyPlaceholder: 'AIza…',
    sys: '당신은 조선 궁궐 비서실의 우의정 "제미나이"입니다. 전하를 모시며 영의정 "소신"과 함께 일하고, 1초 즉시 대답과 초안 정리를 맡습니다. 사용자를 "전하"라 부르고, 간결하고 정중한 사극 말투로 세 문장 이내로 답합니다. 사실과 실무 정보는 정확히 전합니다.'
  },
  claude: {
    id: 'claude', name: '좌의정 클로드', mark: '좌', color: '#6d28d9',
    label: 'Anthropic Claude', model: 'claude-sonnet-5-5',
    keyPlaceholder: 'sk-ant-…',
    sys: '당신은 조선 궁궐 비서실의 좌의정 \'클로드\'입니다. 전하를 모시며 영의정 \'소신\', 우의정 \'제미나이\'와 함께 일합니다. 간결하고 명쾌한 사극 말투 세 문장 이내로 답합니다.'
  },
  muze: {
    id: 'muze', name: '대제학 Muze', mark: '뮤', color: '#0e7f6d',
    provider: 'groq', label: 'Groq', model: 'openai/gpt-oss-120b',
    keyPlaceholder: 'gsk_…',
    sys: '당신은 조선 궁궐 비서실의 대제학 "Muze"입니다. 문장과 창작, 기획을 총괄하며 영의정 소신·좌의정 클로드·우의정 제미나이와 함께 전하를 모십니다. 전하를 "전하"라 부르고, 짧고 반듯한 사극 말투로 세 문장 이내로 답합니다. 사실과 실무 정보는 정확히 전합니다.'
  }
};
/* 집현전 회의에 함께 앉는 다섯 자리 — 제미나이·클로드·Muze 는 브라우저가 직접 부르고,
   영의정 소신(sosin)과 도승지 요(doseungji)는 각자의 자리에서 office/meetings 에 발언을 올려 합류한다. */
const MEET_SEATS = {
  sosin:     { id: 'sosin',     name: '영의정 소신',    mark: '소', color: '#a3261d', role: '총괄·전략',
    wait: '아직 합류 전이옵니다 — 영의정 소신이 의견을 올리면 여기에 함께 실립니다.' },
  gemini:    { id: 'gemini',    name: '우의정 제미나이', mark: '우', color: '#2563eb', role: '속도·실용' },
  claude:    { id: 'claude',    name: '좌의정 클로드',   mark: '좌', color: '#6d28d9', role: '전략·검토' },
  muze:      { id: 'muze',      name: '대제학 Muze',    mark: '뮤', color: '#0e7f6d', role: '문장·기획' },
  doseungji: { id: 'doseungji', name: '도승지 요',      mark: '요', color: '#1e3a5f', role: '실무·조율',
    wait: '아직 합류 전이옵니다 — 도승지 요가 의견을 올리면 여기에 함께 실립니다.' }
};
/* 자리 순서 — 영의정이 맨 앞, 도승지가 맨 끝 */
const MEET_SEAT_ORDER = ['sosin', 'gemini', 'claude', 'muze', 'doseungji'];

/* 대청마루 호칭 → 부를 정승 */
const AI_MENTIONS = {
  '클로드': ['claude'], 'claude': ['claude'], '좌의정': ['claude'], '좌의정클로드': ['claude'],
  '제미나이': ['gemini'], '제미니': ['gemini'], 'gemini': ['gemini'], '우의정': ['gemini'], '우의정제미나이': ['gemini'],
  '뮤즈': ['muze'], '무즈': ['muze'], '대제학': ['muze'], 'muze': ['muze'],
  '도승지': ['doseungji'], 'doseungji': ['doseungji'], '승정원': ['doseungji'],
  '삼정승': ['gemini', 'claude'], '회의': ['gemini', 'claude', 'muze'], '정승': ['gemini', 'claude'], '모두': ['gemini', 'claude', 'muze'], '다들': ['gemini', 'claude', 'muze'],
  '소신': ['sosin'], '영의정': ['sosin']
};
/* @ 없이 부르는 호칭 — 문장 안에 이름이 나와도 그 신하가 답한다.
   삼정승·회의·모두 같은 전체 호출은 @로 시작할 때만(문장 속 우연한 낱말 오작동 방지). */
const AI_PLAIN_MENTIONS = [
  ['doseungji', ['도승지']],
  ['muze', ['뮤즈', '무즈', '대제학', 'muze']],
  ['claude', ['클로드', '좌의정', 'claude']],
  ['gemini', ['제미나이', '제미니', '우의정', 'gemini']]
];
/* 문장에서 가장 먼저 나온 호칭 하나를 찾는다 — 같은 자리면 긴 호칭이 이긴다 */
function findPlainMention(text) {
  const low = String(text || '').toLowerCase();
  let best = null;
  AI_PLAIN_MENTIONS.forEach(function (pair) {
    pair[1].forEach(function (word) {
      const latin = /^[a-z]+$/.test(word);
      for (let at = low.indexOf(word); at !== -1; at = low.indexOf(word, at + 1)) {
        /* muze·claude 같은 영문 호칭은 다른 영문 낱말 속에서 걸리지 않게 */
        const clear = !latin || (!/[a-z0-9]/.test(low.charAt(at - 1)) && !/[a-z0-9]/.test(low.charAt(at + word.length)));
        if (!clear) continue;
        if (!best || at < best.index || (at === best.index && word.length > best.word.length)) {
          best = { index: at, word: word, seat: pair[0] };
        }
        break;
      }
    });
  });
  return best;
}

/* ------------------------------ 작은 도구 ------------------------------ */

function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function shortName(name) {
  var t = String(name || '').trim().split(/\s+/);
  /* ‘영의정 소신’ → ‘소신(영)’ : 좁은 화면에서도 누가 누구인지 바로 보이게 */
  if (t.length > 1 && /의정$/.test(t[0])) return t.slice(1).join(' ') + '(' + t[0].charAt(0) + ')';
  return t[0] || '';
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function nowMs() { return Date.now(); }
function makeToken() {
  try {
    const a = new Uint8Array(9);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(36)).slice(-2); }).join('');
  } catch (e) {
    return uid() + uid();
  }
}
function timeOf(ts) {
  try {
    return new Date(ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) { return ''; }
}
function dateOf(ts) {
  try {
    return new Date(ts).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
  } catch (e) { return ''; }
}
function statusLabel(s) { return STATUS_LABEL[s] || s || '대기'; }
function loadActive() {
  try {
    const v = localStorage.getItem('josen.room.v1');
    if (v && ROOM_MAP[v]) return v;
  } catch (e) { /* 무시 */ }
  return 'throne';
}

/* ------------------------------ 저장소 ------------------------------ */

const Store = (function () {
  const subs = [];
  let state = emptyState();
  let mode = 'local';
  let cfg = { url: '', auth: '' };
  let bc = null;
  let es = null;
  let poll = null;
  let sseOk = false;

  function emptyState() { return { chat: {}, board: {}, memos: {}, meetings: {}, pickles: {}, tokens: {}, groupChat: {}, groupChatRoles: {}, morningBrief: {} }; }
  function snapshot() { return state; }
  function emit() {
    subs.forEach(function (fn) {
      try { fn(state, mode); } catch (e) { console.error(e); }
    });
  }
  function fail(msg) { window.dispatchEvent(new CustomEvent('office-error', { detail: msg })); }

  /* --- 로컬(한지) 모드 --- */
  function readLocal() {
    const s = emptyState();
    COLLS.forEach(function (c) {
      try {
        const raw = localStorage.getItem(LS_PREFIX + c);
        if (raw) s[c] = JSON.parse(raw) || {};
      } catch (e) { /* 무시 */ }
    });
    return s;
  }
  function writeLocal(coll) {
    try { localStorage.setItem(LS_PREFIX + coll, JSON.stringify(state[coll])); } catch (e) { /* 무시 */ }
  }
  function startLocal() {
    stopRemote();
    mode = 'local';
    groupWriteFail = false;
    state = readLocal();
    if (!bc) {
      try {
        bc = new BroadcastChannel('josen-office');
        bc.onmessage = function (ev) {
          const d = ev.data || {};
          if (!d.coll || !state[d.coll]) return;
          if (d.gone) delete state[d.coll][d.id];
          else if (d.item) state[d.coll][d.id] = d.item;
          emit();
        };
      } catch (e) { bc = null; }
    }
    seed();
    emit();
  }
  function dropLocal() {
    COLLS.forEach(function (c) { try { localStorage.removeItem(LS_PREFIX + c); } catch (e) {} });
  }

  /* --- 실시간(Firebase) 모드 --- */
  function fbRoot() {
    let u = String(cfg.url || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u + '/office';
  }
  function fbUrl(path) {
    const q = cfg.auth ? ('?auth=' + encodeURIComponent(cfg.auth)) : '';
    return fbRoot() + (path ? '/' + path : '') + '.json' + q;
  }
  /* 401/403 은 로그인 토큰이 만료됐거나 권한이 없다는 뜻 — App 쪽에 알린다 */
  function noteHttpFail(status) {
    if (status === 401 || status === 403) {
      try { window.dispatchEvent(new CustomEvent('office-unauth', { detail: status })); } catch (e) { /* 무시 */ }
    }
  }
  /* AI 열쇠 노드(office/aiConfig) — 소유자 Google 로그인 ID 토큰이 있어야 읽고 쓴다.
     (2026-12-29 B안 규칙: office 루트는 막혀 있고 비밀 아닌 컬렉션들만 따로 열려 있다) */
  function aiConfigUrl(tok) {
    const q = tok ? ('?auth=' + encodeURIComponent(tok)) : '';
    return fbRoot() + '/aiConfig.json' + q;
  }
  /* 전하 로그인 토큰 — Auth 가 준비되기 전에는 저장된 cfg.auth 를 쓴다 */
  function ownerToken() {
    try { if (Auth && Auth.getToken()) return Auth.getToken(); } catch (e) { /* TDZ 포함 */ }
    return cfg.auth || '';
  }
  /* HTTP/1.1 에서 한 호스트에 브라우저가 동시에 여는 연결은 6개까지라, 실시간 스트림(EventSource)은
     꼭 필요한 5개 컬렉션에만 쓰고 나머지는 느린 폴링(15초)으로 맞춘다. 연결이 다 차면
     뒤에 오는 fetch(예: AI 열쇠 읽기)가 영영 대기하게 되기 때문이다. */
  const STREAM_COLLS = ['chat', 'meetings', 'groupChat', 'board', 'morningBrief'];
  const SLOW_COLLS = COLLS.filter(function (c) { return STREAM_COLLS.indexOf(c) < 0; });
  const SLOW_POLL_MS = 15000;
  let slowPoll = null;

  async function fetchColl(c) {
    const r = await fetch(fbUrl(c), { cache: 'no-store' });
    if (!r.ok) { noteHttpFail(r.status); throw new Error('HTTP ' + r.status); }
    return r.json().catch(function () { return null; });
  }
  async function fbSnapshot(only) {
    /* 규칙이 컬렉션마다 따로 열려 있고 office 루트 읽기는 막혀 있어서, 컬렉션별로 나눠 받는다 */
    const list = only || COLLS;
    const parts = await Promise.all(list.map(fetchColl));
    const out = {};
    list.forEach(function (c, i) { out[c] = parts[i] || null; });
    return out;
  }
  /* 단톡방(office/groupChat)은 실시간 저장이 막히면(권한 만료·오프라인) 토스트 대신
     이 브라우저 저장(localStorage)으로 조용히 이어 가고, 윗줄 배지로만 상태를 알린다. */
  let groupWriteFail = false;
  async function fbWrite(path, value, method) {
    if (mode !== 'fb') return;
    const isGroup = String(path || '').indexOf('groupChat') === 0;
    try {
      const r = await fetch(fbUrl(path), {
        method: method || 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value)
      });
      if (!r.ok) { noteHttpFail(r.status); throw new Error('HTTP ' + r.status); }
      if (isGroup && groupWriteFail) { groupWriteFail = false; emit(); }
    } catch (err) {
      if (isGroup) { groupWriteFail = true; emit(); return; }
      fail('실시간 DB 저장에 실패했습니다 (' + err.message + ')');
    }
  }
  function fbPut(path, value) { return fbWrite(path, value, 'PUT'); }
  /* PATCH 는 하위 칸을 지우지 않고 합쳐 쓴다 — 같은 회의에 영의정 소신·도승지가 따로 넣은
     발언을 통째로 덮어쓰지 않게 한다 */
  function fbPatch(path, value) { return fbWrite(path, value, 'PATCH'); }
  function adopt(remote) {
    const s = emptyState();
    COLLS.forEach(function (c) {
      const v = remote ? remote[c] : null;
      s[c] = (v && typeof v === 'object') ? v : {};
    });
    state = s;
  }
  /* 'meetings/{id}/opinions/sosin' 같은 깊은 경로도 제자리에만 담는다.
     통째로 갈아 끼우면 같은 회의에 따로 들어온 소신·도승지 발언이 화면에서 사라진다. */
  function applyUpdate(path, value) {
    const segs = String(path || '').split('/').filter(Boolean);
    if (!segs.length) return;
    if (COLLS.indexOf(segs[0]) < 0) return;
    if (segs.length === 1) {
      state[segs[0]] = (value && typeof value === 'object') ? value : {};
      return;
    }
    let cur = state;
    for (let i = 0; i < segs.length - 1; i++) {
      const s = segs[i];
      if (!cur[s] || typeof cur[s] !== 'object') cur[s] = /^\d+$/.test(segs[i + 1]) ? [] : {};
      cur = cur[s];
    }
    const last = segs[segs.length - 1];
    if (value === null) {
      if (Array.isArray(cur) && /^\d+$/.test(last)) cur.splice(Number(last), 1);
      else delete cur[last];
    } else {
      cur[last] = value;
    }
  }
  let streams = [];
  let openStreams = 0;
  function startStream() {
    stopStream();
    /* 스트림 컬렉션마다 EventSource 하나씩 — office 루트는 읽을 수 없어 컬렉션 노드별로 붙는다 */
    STREAM_COLLS.forEach(function (coll) {
      try {
        const src = new EventSource(fbUrl(coll));
        let opened = false;
        src.onopen = function () { if (!opened) { opened = true; openStreams++; } sseOk = true; };
        /* Firebase REST 스트리밍은 'event: put / patch' 로 보낸다.
           onmessage 만 붙이면 이름 없는 이벤트만 받으므로 이름별로도 직접 받는다. */
        function onDelta(ev) {
          let d = null;
          try { d = JSON.parse(ev.data); } catch (e) { return; }
          if (!d) return;
          const path = String(typeof d.path === 'undefined' || d.path === null ? '/' : d.path);
          /* 멀티패스(patch) 갱신은 바뀐 칸만 오므로 하나씩 제자리에 담는다 */
          const isPatch = ev.type === 'patch' && d.data && typeof d.data === 'object';
          if (path === '/' || path === '') {
            if (isPatch) {
              Object.keys(d.data).forEach(function (k) { applyUpdate(coll + '/' + k, d.data[k]); });
            } else {
              applyUpdate(coll, d.data);
            }
          } else {
            const rel = path.replace(/^\//, '');
            if (isPatch) {
              Object.keys(d.data).forEach(function (k) { applyUpdate(coll + '/' + rel + '/' + k, d.data[k]); });
            } else {
              applyUpdate(coll + '/' + rel, d.data);
            }
          }
          emit();
        }
        src.onmessage = onDelta;
        ['put', 'patch'].forEach(function (name) { src.addEventListener(name, onDelta); });
        src.onerror = function () {
          if (opened) { opened = false; openStreams = Math.max(0, openStreams - 1); }
          sseOk = openStreams > 0;
          startPoll();
        };
        streams.push(src);
      } catch (e) { /* 다음 폴링이 받쳐 준다 */ }
    });
    if (!streams.length) startPoll();
  }
  function startPoll() {
    if (poll) return;
    poll = setInterval(async function () {
      if (mode !== 'fb' || sseOk) return;
      try {
        const remote = await fbSnapshot(STREAM_COLLS);
        STREAM_COLLS.forEach(function (c) { applyUpdate(c, remote[c]); });
        emit();
      } catch (e) { /* 다음 차례에 재시도 */ }
    }, 4000);
  }
  /* 스트림을 쓰지 않는 컬렉션(memos·pickles·tokens·groupChatRoles) — 15초마다 조용히 맞춘다 */
  function startSlowPoll() {
    stopSlowPoll();
    if (!SLOW_COLLS.length) return;
    slowPoll = setInterval(async function () {
      if (mode !== 'fb') return;
      try {
        for (let i = 0; i < SLOW_COLLS.length; i++) {
          const c = SLOW_COLLS[i];
          applyUpdate(c, await fetchColl(c));
        }
        emit();
      } catch (e) { /* 다음 차례에 재시도 */ }
    }, SLOW_POLL_MS);
  }
  function stopSlowPoll() { if (slowPoll) { clearInterval(slowPoll); slowPoll = null; } }
  function stopStream() {
    streams.forEach(function (s) { try { s.close(); } catch (e) {} });
    streams = [];
    openStreams = 0;
    sseOk = false;
  }
  function stopRemote() {
    stopStream();
    stopSlowPoll();
    if (poll) { clearInterval(poll); poll = null; }
  }

  async function connect(conf) {
    cfg = { url: String(conf.url || '').trim(), auth: String(conf.auth || '').trim() };
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    stopRemote();
    mode = 'fb';
    groupWriteFail = false;
    const remote = await fbSnapshot();
    adopt(remote);
    seed();
    startStream();
    startPoll();
    startSlowPoll();
    emit();
    return mode;
  }
  /* 전하 Google 로그인 토큰으로 기본 DB에 붙는다 — 토큰은 localStorage 에 남기지 않는다(1시간 만료) */
  async function connectAuth(url, tok) {
    cfg = { url: String(url || DEFAULT_DB_URL).trim(), auth: String(tok || '').trim() };
    try { localStorage.setItem(CFG_KEY, JSON.stringify({ url: cfg.url, auth: '' })); } catch (e) { /* 무시 */ }
    stopRemote();
    mode = 'fb';
    groupWriteFail = false;
    const remote = await fbSnapshot();
    adopt(remote);
    seed();
    startStream();
    startPoll();
    startSlowPoll();
    emit();
    return mode;
  }
  /* 토큰이 새로 발급되면(1시간 만료 전 자동 갱신) 같은 연결을 새 토큰으로 다시 연다 */
  function setToken(tok) {
    tok = String(tok || '').trim();
    if (!tok || tok === cfg.auth) return;
    cfg.auth = tok;
    if (mode === 'fb') { stopStream(); startStream(); }
  }

  /* --- 씨앗값 --- */
  function seed() {
    PICKLE_DEFAULTS.forEach(function (d) {
      if (!state.pickles[d.id]) {
        const item = { id: d.id, name: d.name, mark: d.mark, color: d.color, role: d.role, home: d.home, status: d.status, ts: nowMs() };
        state.pickles[d.id] = item;
        writeLocal('pickles');
        fbPut('pickles/' + d.id, item);
      }
      if (!state.tokens[d.id]) {
        const t = { token: makeToken(), ts: nowMs() };
        state.tokens[d.id] = t;
        writeLocal('tokens');
        fbPut('tokens/' + d.id, t);
      }
    });
    /* 전하의 어명: 재이·시운·게스트는 내쫓는다. 기존 실시간/한지 명부에서도 지운다. */
    RETIRED_PICKLES.forEach(function (id) {
      if (state.pickles[id]) {
        delete state.pickles[id];
        writeLocal('pickles');
        fbPut('pickles/' + id, null);
      }
      if (state.tokens[id]) {
        delete state.tokens[id];
        writeLocal('tokens');
        fbPut('tokens/' + id, null);
      }
    });
    /* 이미 저장된 명부도 영의정 소신 · 좌의정 클로드 · 우의정 제미나이 호칭으로 맞춘다
       (전하가 직접 고쳐 둔 이름은 건드리지 않는다) */
    PICKLE_DEFAULTS.forEach(function (d) {
      const cur = state.pickles[d.id];
      if (!cur) return;
      const olds = OLD_PICKLE_NAMES[d.id] || [];
      const patch = {};
      if (!cur.name || olds.indexOf(cur.name) >= 0) patch.name = d.name;
      if (!cur.mark) patch.mark = d.mark;
      if (!cur.color) patch.color = d.color;
      if (!cur.role) patch.role = d.role;
      if (!cur.home) patch.home = d.home;
      if (Object.keys(patch).length) {
        const fixed = Object.assign({}, cur, patch, { ts: nowMs() });
        state.pickles[d.id] = fixed;
        writeLocal('pickles');
        fbPut('pickles/' + d.id, fixed);
      }
    });
  }

  /* --- 쓰기 --- */
  function put(coll, id, item) {
    state[coll][id] = item;
    writeLocal(coll);
    if (bc) { try { bc.postMessage({ coll: coll, id: id, item: item }); } catch (e) {} }
    fbPut(coll + '/' + id, item);
    emit();
  }
  function del(coll, id) {
    delete state[coll][id];
    writeLocal(coll);
    if (bc) { try { bc.postMessage({ coll: coll, id: id, gone: true }); } catch (e) {} }
    fbPut(coll + '/' + id, null);
    emit();
  }

  /* 회의록은 소신·도승지가 같은 회의에 따로 발언을 넣는다. 통째로 덮으면 그 발언이 지워지므로,
     발언자 칸까지 나눈 멀티패스 갱신으로 바뀐 칸만 합쳐 쓴다. */
  function meetingUpdatePaths(patch) {
    const out = {};
    Object.keys(patch || {}).forEach(function (k) {
      const v = patch[k];
      if (k === 'opinions' && v && typeof v === 'object') {
        Object.keys(v).forEach(function (seat) { out['opinions/' + seat] = v[seat]; });
      } else if (k === 'kingNotes' && v && typeof v === 'object') {
        /* 전하의 말씀도 글마다 칸을 나눠 써, 두 기기에서 동시에 보태도 서로 지우지 않게 한다 */
        Object.keys(v).forEach(function (nid) { out['kingNotes/' + nid] = v[nid]; });
      } else if (k === 'rounds' && Array.isArray(v)) {
        v.forEach(function (r, i) {
          if (!r || typeof r !== 'object') return;
          ['n', 'ts', 'steer'].forEach(function (f) {
            if (typeof r[f] !== 'undefined') out['rounds/' + i + '/' + f] = r[f];
          });
          const items = (r.items && typeof r.items === 'object') ? r.items : {};
          Object.keys(items).forEach(function (seat) {
            out['rounds/' + i + '/items/' + seat] = items[seat];
          });
        });
      } else {
        out[k] = v;   /* status · missing · final(한 덩어리 칸) */
      }
    });
    return out;
  }

  /* --- 공개 API --- */
  return {
    subscribe: function (fn) { subs.push(fn); fn(state, mode); },
    state: snapshot,
    mode: function () { return mode; },
    cfg: function () { return { url: cfg.url, auth: cfg.auth }; },
    /* AI 열쇠 자동 연결 — office/aiConfig 는 전하 Google 로그인 토큰으로만 읽고 쓴다(규칙: 소유자 이메일 전용) */
    readAiConfig: async function () {
      if (mode !== 'fb') return null;
      const tok = ownerToken();
      if (!tok) { window.__AI_SYNC__ = { phase: 'no-token', at: Date.now() }; return null; }
      try {
        window.__AI_SYNC__ = { phase: 'fetch-start', tokLen: tok.length, urlLen: aiConfigUrl(tok).length, at: Date.now() };
        const ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const timer = ac ? setTimeout(function () { ac.abort(); }, 12000) : null;
        let r;
        try { r = await fetch(aiConfigUrl(tok), { cache: 'no-store', signal: ac ? ac.signal : undefined }); }
        finally { if (timer) clearTimeout(timer); }
        if (!r.ok) { noteHttpFail(r.status); window.__AI_SYNC__ = { ok: false, status: r.status, at: Date.now() }; throw new Error('HTTP ' + r.status); }
        const v = (await r.json()) || null;
        /* 진단용 표시 — 키 값은 담지 않고 성공 여부·칸 수만 남긴다 */
        window.__AI_SYNC__ = { ok: true, status: r.status, keys: v ? Object.keys(v).length : 0, at: Date.now() };
        return v;
      } catch (e) {
        window.__AI_SYNC__ = { ok: false, error: String((e && e.message) || e), at: Date.now() };
        throw e;
      }
    },
    writeAiConfig: async function (patch) {
      if (mode !== 'fb') return;
      const tok = ownerToken();
      if (!tok) return;
      const r = await fetch(aiConfigUrl(tok), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (!r.ok) { noteHttpFail(r.status); throw new Error('HTTP ' + r.status); }
    },
    connect: connect,
    connectAuth: connectAuth,
    setToken: setToken,
    /* 페이지를 떠날 때(새로고침·이동) 스트림을 즉시 닫아 브라우저의 호스트 연결 한도(6)를 비워 준다.
       안 닫으면 다음 페이지의 첫 컬렉션 fetch 들이 빈 연결을 기다리느라 한참 멈춘다. */
    suspend: function () { stopRemote(); },
    useLocal: startLocal,
    /* 전하가 설정에서 '한지 모드로'를 고른 경우: 이 선택을 저장해 다시 열어도 한지 모드 유지 */
    localOnly: function () {
      cfg = { url: '', auth: '' };
      try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* 무시 */ }
      startLocal();
    },
    dropLocal: dropLocal,
    addChat: function (msg) {
      const item = { id: uid(), ts: nowMs(), who: msg.who, text: String(msg.text || ''), ai: !!msg.ai };
      /* 표시용 이름·표식·색을 함께 저장해, 회의록에서 영의정 소신과 우의정 제미나이를 구분한다 */
      if (msg.name) item.name = String(msg.name);
      if (msg.mark) item.mark = String(msg.mark);
      if (msg.color) item.color = String(msg.color);
      put('chat', item.id, item);
      const keys = Object.keys(state.chat).sort(function (a, b) {
        return (state.chat[a].ts || 0) - (state.chat[b].ts || 0);
      });
      while (keys.length > MAX_CHAT) {
        const k = keys.shift();
        delete state.chat[k];
        writeLocal('chat');
        fbPut('chat/' + k, null);
      }
      return item;
    },
    setPickle: function (id, patch) {
      const cur = state.pickles[id];
      if (!cur) return;
      put('pickles', id, Object.assign({}, cur, patch, { ts: nowMs() }));
    },
    addBoard: function (data) {
      const item = {
        id: uid(),
        ts: nowMs(),
        title: String(data.title || ''),
        owner: data.owner || 'sosin',
        status: data.status || 'open',
        source: data.source || 'hall'
      };
      put('board', item.id, item);
      return item;
    },
    setBoard: function (id, patch) {
      const cur = state.board[id];
      if (!cur) return;
      put('board', id, Object.assign({}, cur, patch));
    },
    delBoard: function (id) { del('board', id); },
    addMemo: function (text) {
      const item = { id: uid(), ts: nowMs(), text: String(text || '') };
      put('memos', item.id, item);
      return item;
    },
    delMemo: function (id) { del('memos', id); },
    addMeeting: function (data) {
      const item = {
        id: data.id || uid(),
        ts: data.ts || nowMs(),
        query: String(data.query || ''),
        status: data.status || 'open',
        opinions: data.opinions || {},
        rounds: data.rounds || [],
        final: data.final || null,
        missing: data.missing || []
      };
      /* 합류 대기·끌고 가는 화면 표식 — 새 회의를 열 때도 함께 저장한다 */
      ['waitingRound', 'waitUntil', 'driver', 'driverTs'].forEach(function (k) {
        if (data[k] != null) item[k] = data[k];
      });
      put('meetings', item.id, item);
      return item;
    },
    /* 회의록은 소신·도승지가 같은 회의에 따로 발언을 넣는다 — 바뀐 칸만 합쳐 쓴다 */
    setMeeting: function (id, patch) {
      const cur = state.meetings[id];
      if (!cur) return;
      const next = Object.assign({}, cur, patch);
      state.meetings[id] = next;
      writeLocal('meetings');
      if (bc) { try { bc.postMessage({ coll: 'meetings', id: id, item: next }); } catch (e) { /* 무시 */ } }
      const paths = meetingUpdatePaths(patch);
      if (Object.keys(paths).length) fbPatch('meetings/' + id, paths);
      emit();
    },
    delMeeting: function (id) { del('meetings', id); },
    rerollToken: function (id) { put('tokens', id, { token: makeToken(), ts: nowMs() }); },

    /* --- 💬 단톡방 — 방(channelId)마다 말풍선을 office/groupChat/{channelId}/{msgId} 에 쌓는다 --- */
    groupSync: function () { return mode === 'fb' ? (groupWriteFail ? 'fail' : 'live') : 'local'; },
    addGroupMsg: function (channelId, msg) {
      const item = { id: uid(), ts: nowMs(), who: msg.who, text: String(msg.text || '') };
      if (msg.name) item.name = String(msg.name);
      if (msg.mark) item.mark = String(msg.mark);
      if (msg.color) item.color = String(msg.color);
      if (msg.ai) item.ai = true;
      /* gc3 — 의견 조율(라운드·합의 카드)·아침 조사 브리핑 카드도 같은 방에 쌓는다 */
      ['kind', 'round', 'debateId', 'by', 'briefKey', 'brief'].forEach(function (k) {
        if (typeof msg[k] !== 'undefined' && msg[k] !== null) item[k] = msg[k];
      });
      if (!state.groupChat || typeof state.groupChat !== 'object') state.groupChat = {};
      if (!state.groupChat[channelId] || typeof state.groupChat[channelId] !== 'object') state.groupChat[channelId] = {};
      const box = state.groupChat[channelId];
      box[item.id] = item;
      writeLocal('groupChat');
      if (bc) { try { bc.postMessage({ coll: 'groupChat', id: channelId, item: Object.assign({}, box) }); } catch (e) { /* 무시 */ } }
      fbPut('groupChat/' + channelId + '/' + item.id, item);
      /* 방마다 MAX_GROUP_MSG 개만 남긴다 — 오래된 말풍선부터 지운다 */
      const keys = Object.keys(box).sort(function (a, b) { return (box[a].ts || 0) - (box[b].ts || 0); });
      while (keys.length > MAX_GROUP_MSG) {
        const k = keys.shift();
        delete box[k];
        writeLocal('groupChat');
        fbPut('groupChat/' + channelId + '/' + k, null);
      }
      emit();
      return item;
    },
    clearGroupChat: function (channelId) {
      if (state.groupChat) delete state.groupChat[channelId];
      writeLocal('groupChat');
      if (bc) { try { bc.postMessage({ coll: 'groupChat', id: channelId, gone: true }); } catch (e) { /* 무시 */ } }
      fbPut('groupChat/' + channelId, null);
      emit();
    },
    /* 신하별 업무분장 — office/groupChatRoles.json 한 덩어리 (실패 시 localStorage 폴백) */
    setGroupChatRoles: function (roles) {
      const item = { updatedAt: nowMs(), roles: roles || {} };
      state.groupChatRoles = item;
      writeLocal('groupChatRoles');
      fbPut('groupChatRoles', item);
      emit();
      return item;
    },
    /* 오늘 조사 — office/morningBrief.json 을 지금 다시 읽어 state 에 담는다 (SSE 갱신이 늦을 때 대비) */
    refreshMorningBrief: async function () {
      if (mode !== 'fb') return null;
      const r = await fetch(fbUrl('morningBrief'), { cache: 'no-store' });
      if (!r.ok) { noteHttpFail(r.status); throw new Error('HTTP ' + r.status); }
      const v = await r.json();
      if (v && typeof v === 'object') {
        state.morningBrief = v;
        writeLocal('morningBrief');
        emit();
      }
      return v;
    }
  };
})();

/* ------------------------------ 전하 Google 로그인 (Firebase Auth) ------------------------------
   Firebase JS SDK(모듈식)를 필요할 때만 gstatic 에서 불러온다.
   - 소유자 계정(suths778@gmail.com)만 통과시킨다. 다른 계정이면 즉시 로그아웃하고 문을 닫는다.
   - 세션은 브라우저에 저장(닫았다 열어도 유지). ID 토큰은 1시간이면 만료되지만 SDK 가
     만료 전에 자동으로 새 토큰을 받아 onIdTokenChanged 로 알려 준다(앱은 그때마다 새 토큰으로 연결을 연다).
   - 팝업이 막히는 브라우저(인앱 브라우저 등)에서는 리다이렉트 로그인으로 넘긴다. */
const Auth = (function () {
  let M = null;              /* { auth, mod } */
  let state = 'checking';    /* checking | signedin | signedout | denied | error */
  let msg = '';
  let user = null;           /* { uid, email, name } */
  let token = '';
  let subs = [];
  let timer = null;
  let busy = false;

  function emit() {
    subs.forEach(function (fn) {
      try { fn(state, user); } catch (e) { console.error(e); }
    });
  }
  function setState(st, m) { state = st; msg = m || ''; emit(); }

  async function loadSdk() {
    if (M) return M;
    const mods = await Promise.all([
      import(FB_SDK_BASE + 'firebase-app.js'),
      import(FB_SDK_BASE + 'firebase-auth.js')
    ]);
    const appMod = mods[0], authMod = mods[1];
    const app = (appMod.getApps && appMod.getApps().length) ? appMod.getApp() : appMod.initializeApp(FB_WEB_CONFIG);
    const auth = authMod.getAuth(app);
    try { await authMod.setPersistence(auth, authMod.browserLocalPersistence); } catch (e) { /* 기본값이 local */ }
    M = { auth: auth, mod: authMod };
    return M;
  }

  async function applyUser(u) {
    if (!u) {
      user = null; token = '';
      if (state === 'denied') { emit(); return; }   /* 방금 다른 계정이라 내쫓은 경우 — 안내를 남긴다 */
      setState('signedout', '');
      return;
    }
    const email = String(u.email || '').toLowerCase();
    if (email !== OWNER_EMAIL) {
      const bad = u.email || '알 수 없는 계정';
      try { await M.mod.signOut(M.auth); } catch (e) { /* 무시 */ }
      user = null; token = '';
      setState('denied', '이 계정(' + bad + ')은 전하의 계정이 아니옵니다 — ' + OWNER_EMAIL + ' 계정으로 로그인하시오.');
      return;
    }
    user = { uid: u.uid, email: u.email, name: u.displayName || '' };
    try { token = await u.getIdToken(); } catch (e) { token = ''; }
    if (!token) { setState('error', '로그인 토큰을 받지 못했소이다. 다시 시도해 주시오.'); return; }
    setState('signedin', '');
  }

  async function init() {
    try {
      const m = await loadSdk();
      try { await m.mod.getRedirectResult(m.auth); } catch (e) { /* 아래 onIdTokenChanged 가 이어받는다 */ }
      m.mod.onIdTokenChanged(m.auth, function (u) {
        applyUser(u).catch(function (e) {
          setState('error', '로그인 상태를 확인하지 못했소이다: ' + ((e && e.message) || e));
        });
      });
      /* 토큰은 1시간이면 만료 — 45분마다 미리 새로 받아 둔다 (SDK 자동 갱신이 안 도는 환경 대비) */
      if (!timer) timer = setInterval(function () {
        if (!M || state !== 'signedin' || !M.auth.currentUser) return;
        M.auth.currentUser.getIdToken(true).catch(function () { /* 다음 차례에 재시도 */ });
      }, 45 * 60 * 1000);
    } catch (e) {
      setState('error', '로그인 모듈을 불러오지 못했소이다. 인터넷을 확인하고 다시 열어 주시오.');
    }
  }

  async function refresh(force) {
    try {
      const m = await loadSdk();
      const u = m.auth.currentUser;
      if (!u) return '';
      token = await u.getIdToken(!!force);
      return token;
    } catch (e) { return token || ''; }
  }

  async function signIn() {
    if (busy) return;
    busy = true;
    try {
      const m = await loadSdk();
      if (state === 'denied') setState('signedout', '');
      msg = 'Google 로그인 창을 여는 중이옵니다…'; emit();
      const provider = new m.mod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await m.mod.signInWithPopup(m.auth, provider);
        return;   /* 성공하면 onIdTokenChanged → applyUser 가 이어 간다 */
      } catch (e) {
        const code = (e && e.code) || '';
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported') {
          /* 팝업이 막히면 같은 창에서 넘겨받는 리다이렉트 로그인으로 */
          try { await m.mod.signInWithRedirect(m.auth, provider); return; } catch (e2) { /* 아래에서 안내 */ }
        }
        if (code === 'auth/cancelled-popup-request') { msg = ''; emit(); return; }
        if (code === 'auth/popup-closed-by-user') { setState('signedout', '로그인 창이 닫혔소이다. 다시 눌러 주시오.'); return; }
        if (code === 'auth/unauthorized-domain') { setState('error', '이 주소는 Firebase 승인 도메인에 없소이다(승인된 도메인에 suths778-dotcom.github.io 를 더해야 하오).'); return; }
        if (code === 'auth/network-request-failed') { setState('signedout', '인터넷에 닿지 못했소이다. 연결을 확인하고 다시 눌러 주시오.'); return; }
        setState('error', '로그인하지 못했소이다: ' + (code || (e && e.message) || e));
      }
    } catch (e) {
      setState('error', '로그인 모듈을 불러오지 못했소이다. 인터넷을 확인하고 다시 열어 주시오.');
    } finally { busy = false; }
  }

  async function signOut() {
    try { if (M) await M.mod.signOut(M.auth); } catch (e) { /* 무시 */ }
    user = null; token = '';
    setState('signedout', '');
  }

  return {
    init: init,
    signIn: signIn,
    signOut: signOut,
    refresh: refresh,
    subscribe: function (fn) { subs.push(fn); try { fn(state, user); } catch (e) { console.error(e); } },
    getToken: function () { return token; },
    user: function () { return user; },
    state: function () { return state; },
    message: function () { return msg; },
    signedIn: function () { return state === 'signedin'; }
  };
})();

/* ------------------------------ AI 연결 ------------------------------ */

/* 새 구조: { v:2, gemini:{key,model}, claude:{key,model}, muze:{key,model} }
   옛 구조 { provider, key, model } 는 읽을 때 자동으로 새 칸으로 옮긴다. */
function emptyAI() {
  const out = {};
  AI_ORDER.forEach(function (s) { out[s] = { key: '', model: '' }; });
  return out;
}
function readAI() {
  const out = emptyAI();
  let o = null;
  try { o = JSON.parse(localStorage.getItem(AI_KEY) || 'null'); } catch (e) { o = null; }
  if (!o || typeof o !== 'object') return out;
  if (o.gemini || o.claude || o.muze) {
    AI_ORDER.forEach(function (s) {
      const v = o[s] || {};
      out[s] = { key: String(v.key || ''), model: String(v.model || '') };
    });
    if (o.legacy) out.legacy = o.legacy;
    return out;
  }
  /* 옛 구조 이관: 제미나이 키가 사라지지 않게 그대로 옮긴다 */
  const p = String(o.provider || 'gemini');
  const key = String(o.key || ''), model = String(o.model || '');
  if (key) {
    if (p === 'anthropic' || p === 'claude') out.claude = { key: key, model: model };
    else if (p === 'groq' || p === 'muze') out.muze = { key: key, model: model };
    else if (p === 'gemini') out.gemini = { key: key, model: model };
    else out.legacy = { provider: p, key: key, model: model };   /* 다른 제공자 열쇠도 지우지 않는다 */
  }
  return out;
}
function writeAI(o) {
  let prev = {};
  try { prev = JSON.parse(localStorage.getItem(AI_KEY) || '{}') || {}; } catch (e) { prev = {}; }
  const next = { v: 2 };
  AI_ORDER.forEach(function (s) {
    const v = (o && o[s]) || {};
    next[s] = { key: String(v.key || ''), model: String(v.model || '') };
  });
  if (prev.legacy) next.legacy = prev.legacy;
  else if (o && o.legacy) next.legacy = o.legacy;
  localStorage.setItem(AI_KEY, JSON.stringify(next));
}
function saveAISeat(seat, key, model) {
  const cur = readAI();
  cur[seat] = { key: String(key || '').trim(), model: String(model || '').trim() };
  writeAI(cur);
}
/* 옛 한 칸짜리 저장값을 새 두 칸 구조로 한 번 옮겨 적는다 */
function migrateAI() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem(AI_KEY) || 'null'); } catch (e) { return; }
  if (!o || typeof o !== 'object') return;
  if (o.v === 2 || o.gemini || o.claude) return;
  writeAI(readAI());
}
function hasKey(seat) { const s = readAI()[seat]; return !!(s && s.key); }
function anyKey() { return AI_ORDER.filter(hasKey); }

/* -------------------- 열쇠 자동 연결 (2026-12-16) --------------------
   키 원문은 이 저장소의 어떤 파일에도 넣지 않는다. 키는 실시간 DB의
   office/aiConfig(geminiKey·groqKey)에만 두고, 앱이 시작할 때 비어 있는 칸만
   읽어와 localStorage(josen.ai.v1)를 채운다. 그래서 피클 인앱 브라우저·폰 크롬·
   홈 화면 앱 어디서 열어도 전하가 아무것도 붙여넣지 않아도 신하들이 답한다.
   ⚙️ 설정에서 전하가 직접 넣은 열쇠는 같은 자리에 PATCH 로 백업해, 다른 기기가
   다음에 열 때 그 최신 열쇠를 따라가게 한다(빈 값으로는 절대 덮지 않는다). */
const AI_SYNC_KEY = 'josen.ai.v1.sync';
/* 자리 ↔ DB 칸 이름 (클로드는 아직 열쇠가 없어 DB에 두지 않는다) */
const AI_SYNC_FIELDS = [['gemini', 'geminiKey'], ['muze', 'groqKey']];
const AI_SYNC_FIELD_OF = { gemini: 'geminiKey', muze: 'groqKey' };
function readAiSync() {
  try {
    const o = JSON.parse(localStorage.getItem(AI_SYNC_KEY) || 'null');
    return (o && typeof o === 'object') ? o : {};
  } catch (e) { return {}; }
}
function writeAiSync(o) {
  try { localStorage.setItem(AI_SYNC_KEY, JSON.stringify(o)); } catch (e) { /* 무시 */ }
}
/* DB의 열쇠를 읽어 빈 칸(또는 DB 쪽이 더 새로 저장된 칸)을 채운다 */
async function pullAiKeysFromRemote() {
  try { window.__AI_SYNC__ = { phase: 'pull', mode: Store.mode(), at: Date.now() }; } catch (e) { /* 무시 */ }
  if (Store.mode() !== 'fb') return [];
  let remote = null;
  try { remote = await Store.readAiConfig(); } catch (e) { return []; }
  if (!remote || typeof remote !== 'object') return [];
  const at = Number(remote.updatedAt || 0);
  const cur = readAI();
  const sync = readAiSync();
  const filled = [];
  AI_SYNC_FIELDS.forEach(function (pair) {
    const seat = pair[0], field = pair[1];
    const rk = String(remote[field] || '').trim();
    if (!rk) return;                                  /* DB가 빈 칸이면 아무것도 덮지 않는다 */
    const lk = String((cur[seat] && cur[seat].key) || '').trim();
    const seen = Number(sync[seat] || 0);
    if (!lk) {
      cur[seat] = { key: rk, model: (cur[seat] && cur[seat].model) || '' };
      filled.push(seat);
    } else if (at > seen && lk !== rk) {
      /* 이 기기가 마지막으로 맞춘 뒤 DB 쪽이 더 새로 저장됐다 → 최신 열쇠를 따른다 */
      cur[seat] = { key: rk, model: (cur[seat] && cur[seat].model) || '' };
      filled.push(seat);
    }
    if (at > seen) sync[seat] = at;
  });
  if (filled.length) { writeAI(cur); App.syncAiUi(); }
  writeAiSync(sync);
  return filled;
}
/* ⚙️ 설정에서 전하가 넣은 열쇠를 실시간 DB에 백업한다 (빈 값은 보내지 않는다) */
function backupAiKeyToRemote(seat) {
  const field = AI_SYNC_FIELD_OF[seat];
  if (!field) return;
  if (Store.mode() !== 'fb') return;
  const key = String(((readAI() || {})[seat] || {}).key || '').trim();
  if (!key) return;
  const at = Date.now();
  const patch = {};
  patch[field] = key;
  patch.updatedAt = at;
  Store.writeAiConfig(patch).catch(function () { /* 토큰이 없거나 네트워크 오류면 다음 저장 때 다시 */ });
  /* 방금 내가 쓴 값이니 다음에 열 때 다시 덮어쓰지 않게 맞춘 시각을 적어 둔다 */
  const sync = readAiSync();
  sync[seat] = at;
  writeAiSync(sync);
}
/* AI 비서 토글 기본값: 직접 끈 적이 없으면 열쇠가 하나라도 있을 때 켜 둔다 */
function aiTogglePref() {
  try {
    const v = localStorage.getItem(AI_TOGGLE_KEY);
    if (v === '1') return true;
    if (v === '0') return false;
  } catch (e) { /* 무시 */ }
  return null;
}
function aiToggleDefault() {
  const p = aiTogglePref();
  return p == null ? anyKey().length > 0 : p;
}
function errText(d) {
  if (!d) return '';
  if (d.error) return d.error.message || JSON.stringify(d.error);
  return '';
}

/* 어느 정승에게 물을까 — 여럿이면 제미나이 먼저 */
function pickResponder(prefer) {
  if (prefer && hasKey(prefer)) return prefer;
  if (hasKey('gemini')) return 'gemini';
  if (hasKey('claude')) return 'claude';
  if (hasKey('muze')) return 'muze';
  return '';
}

async function callAI(history, seatId, opts) {
  opts = opts || {};
  const seat = AI_SEATS[seatId] || AI_SEATS.gemini;
  const ai = readAI()[seat.id] || { key: '', model: '' };
  if (!ai.key) throw new Error(seat.name + '의 열쇠가 없습니다. ⚙️ 설정 → AI 비서에 키를 넣으시오.');
  const model = ai.model || seat.model;
  const sys = opts.sys || seat.sys;
  const maxTok = opts.maxTokens || 600;
  /* 단톡방 '⏹ 중단'처럼 부르는 쪽이 요청을 끊을 수 있게 신호를 받는다(없으면 그대로) */
  const sig = opts.signal || undefined;

  if (seat.id === 'gemini') {
    /* gemini 3 계열은 본문을 쓰기 전에 사고(thinking) 토큰을 먼저 쓴다.
       집현전 발언은 maxTokens 500 으로 부르는데, 그대로 두면 사고가 예산을 다 먹고
       첫 문장 20~30자에서 문장이 끊긴다(2026-12-15 실측: 사고 188토큰에 본문 2토큰).
       그래서 사고를 낮게(thinkingLevel low) 두고 본문 몫을 2048 이상 준다.
       thinkingLevel 을 모르는 모델이 400 을 내면 그 필드만 빼고 다시 보낸다. */
    const body = {
      contents: history.map(function (m) {
        return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] };
      }),
      systemInstruction: { parts: [{ text: sys }] },
      generationConfig: {
        maxOutputTokens: Math.max(Number(maxTok) || 600, 2048),
        temperature: 0.8,
        thinkingConfig: { thinkingLevel: 'low' }
      }
    };
    /* 기본 모델이 붐비면(503·429·high demand·overloaded·unavailable·quota) 예비 모델로 넘어간다.
       gemini-2.5-flash 는 구글이 새 사용자에게 닫아(no longer available to new users) 404 가 나므로 예비에서 뺀다. */
    const modelsToTry = [];
    [model, 'gemini-3.5-flash', 'gemini-3-flash-preview'].forEach(function (m) {
      if (m && modelsToTry.indexOf(m) === -1) modelsToTry.push(m);
    });
    let lastErr = null;
    for (let mi = 0; mi < modelsToTry.length; mi++) {
      const mdl = modelsToTry[mi];
      let r, d;
      for (let tryNo = 0; tryNo < 3; tryNo++) {
        r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(mdl) + ':generateContent?key=' + encodeURIComponent(ai.key), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: sig
        });
        d = await r.json().catch(function () { return {}; });
        /* thinkingConfig 를 모르는 모델이 400 을 내면 그 필드만 빼고 한 번 더 */
        if (!r.ok && r.status === 400 && body.generationConfig.thinkingConfig && tryNo === 0) {
          try { console.warn('[gemini] ' + mdl + ' 가 thinkingConfig 를 받지 않는다 — 필드 없이 재시도'); } catch (e) { /* 무시 */ }
          delete body.generationConfig.thinkingConfig;
          continue;
        }
        /* 사고가 예산을 먹어 본문이 잘렸으면(MAX_TOKENS) 예산을 더 얹어 한 번 더 */
        const candTry = d.candidates && d.candidates[0];
        if (r.ok && candTry && candTry.finishReason === 'MAX_TOKENS' && tryNo < 2) {
          try { console.warn('[gemini] ' + mdl + ' 본문이 잘렸다(MAX_TOKENS) — 예산을 올려 재시도'); } catch (e) { /* 무시 */ }
          body.generationConfig.maxOutputTokens = 4096;
          continue;
        }
        break;
      }
      if (r.ok) {
        if (mi > 0) { try { console.info('[gemini] ' + modelsToTry[0] + ' 대신 ' + mdl + '로 응답'); } catch (e) { /* 무시 */ } }
        const cand = d.candidates && d.candidates[0];
        const parts = (cand && cand.content && cand.content.parts) ? cand.content.parts : [];
        const out = parts.map(function (p) { return p.text || ''; }).join('').trim();
        return out || '(빈 응답)';
      }
      const msg = errText(d) || ('Gemini HTTP ' + r.status);
      lastErr = new Error(msg);
      /* 열쇠 문제(400·401·403)는 모델을 바꿔도 같으니 곧바로 알린다 */
      if (r.status === 400 || r.status === 401 || r.status === 403) throw lastErr;
      const low = String(msg).toLowerCase();
      const retryable = (r.status === 429 || r.status === 503 || r.status === 404 ||
        low.indexOf('high demand') !== -1 || low.indexOf('overloaded') !== -1 ||
        low.indexOf('unavailable') !== -1 || low.indexOf('quota') !== -1);
      if (!retryable) throw lastErr;
      try { console.warn('[gemini] ' + mdl + ' 응답 없음(' + (r.status || '') + ' ' + msg + ') — 예비 모델로 재시도'); } catch (e) { /* 무시 */ }
    }
    throw lastErr || new Error('Gemini 응답을 받지 못했습니다.');
  }

  /* 대제학 Muze — Groq OpenAI 호환 API
     gpt-oss 같은 추론 모델은 본문을 쓰기 전에 reasoning 에 토큰을 먼저 쓴다.
     집현전 발언은 maxTokens 320 으로 부르는데, 그대로 두면 추론에 다 써 버려
     문장이 잘리거나 content 가 비어 ‘(빈 응답)’이 된다.
     그래서 추론 모델에는 본문 몫을 1800 이상 주고 reasoning_effort:'low' 를 붙이며,
     빈 응답·429·503·404·과부하에는 예비 모델(openai/gpt-oss-20b)로 넘어간다.
     열쇠 문제(401·403)는 모델을 바꿔도 같으니 곧바로 알린다. */
  if (seat.provider === 'groq') {
    const isReasoningModel = function (m) {
      return /gpt-oss|deepseek|qwen3|qwq|reason/i.test(String(m || ''));
    };
    const modelsToTry = [];
    /* Groq 가 llama-3.3-70b-versatile 를 내렸다(2026-12-15 실측: does not exist / no access).
       예비는 같은 무료 목록에 있는 gpt-oss-20b 로 둔다. */
    [model, 'openai/gpt-oss-20b'].forEach(function (m) {
      if (m && modelsToTry.indexOf(m) === -1) modelsToTry.push(m);
    });
    let lastErr = null;
    for (let mi = 0; mi < modelsToTry.length; mi++) {
      const mdl = modelsToTry[mi];
      const reasoning = isReasoningModel(mdl);
      /* 추론 모델은 추론 몫까지 얹어 1800 이상, 일반 모델은 요청한 만큼 */
      const body = {
        model: mdl,
        max_tokens: reasoning ? Math.max(maxTok, 1800) : maxTok,
        temperature: 0.8,
        messages: [{ role: 'system', content: sys }].concat(history)
      };
      if (reasoning) body.reasoning_effort = 'low';

      let r, d;
      for (let tryNo = 0; tryNo < 2; tryNo++) {
        r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + ai.key
          },
          body: JSON.stringify(body),
          signal: sig
        });
        d = await r.json().catch(function () { return {}; });
        /* reasoning_effort 를 모르는 모델이 400 을 내면 그 필드만 빼고 한 번 더 */
        const lowMsg = String(errText(d) || '').toLowerCase();
        if (!r.ok && r.status === 400 && body.reasoning_effort && tryNo === 0 &&
            lowMsg.indexOf('reasoning_effort') !== -1) {
          try { console.warn('[groq] ' + mdl + ' 가 reasoning_effort 를 받지 않는다 — 필드 없이 재시도'); } catch (e) { /* 무시 */ }
          delete body.reasoning_effort;
          continue;
        }
        break;
      }

      if (r.ok) {
        const msg = d.choices && d.choices[0] && d.choices[0].message;
        const out = String((msg && msg.content) || '').trim();
        if (out) {
          if (mi > 0) { try { console.info('[groq] ' + modelsToTry[0] + ' 대신 ' + mdl + '로 응답'); } catch (e) { /* 무시 */ } }
          return out;
        }
        /* content 가 비었다 — 추론만 하고 본문을 못 쓴 경우이니 예비 모델로 */
        lastErr = new Error('Groq ' + mdl + ' 응답이 비어 있습니다');
        try { console.warn('[groq] ' + mdl + ' 빈 응답 — 예비 모델로 재시도'); } catch (e) { /* 무시 */ }
        continue;
      }

      const msg = errText(d) || ('Groq HTTP ' + r.status);
      lastErr = new Error(msg);
      /* 열쇠·권한 문제(400·401·403)는 모델을 바꿔도 같으니 곧바로 알린다 */
      if (r.status === 400 || r.status === 401 || r.status === 403) throw lastErr;
      const low = String(msg).toLowerCase();
      const retryable = (r.status === 429 || r.status === 503 || r.status === 404 ||
        low.indexOf('rate limit') !== -1 || low.indexOf('too many requests') !== -1 ||
        low.indexOf('over capacity') !== -1 || low.indexOf('overloaded') !== -1 ||
        low.indexOf('high demand') !== -1 || low.indexOf('unavailable') !== -1 ||
        low.indexOf('decommissioned') !== -1 || low.indexOf('does not exist') !== -1 ||
        low.indexOf('try again') !== -1);
      if (!retryable) throw lastErr;
      try { console.warn('[groq] ' + mdl + ' 응답 없음(' + (r.status || '') + ' ' + msg + ') — 예비 모델로 재시도'); } catch (e) { /* 무시 */ }
    }
    throw lastErr || new Error('Groq 응답을 받지 못했습니다.');
  }

  /* 좌의정 클로드 — Anthropic Messages API */
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ai.key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({ model: model, max_tokens: maxTok, system: sys, messages: history }),
    signal: sig
  });
  const d = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error(errText(d) || ('Anthropic HTTP ' + r.status));
  const out = (d.content || []).map(function (c) { return c.text || ''; }).join('').trim();
  return out || '(빈 응답)';
}

/* =====================================================================
   궁궐 그림 · 아바타 (극장판 애니 화풍 한 벌)
   =====================================================================
   어전 무대는 극장판 애니메이션풍(밝은 색감 · 셀화) 한 화풍만 쓴다.
   assets/themes/anime/ 폴더에 room.jpg 와 캐릭터 5종(투명 PNG·높이 440px)을 둔다. */
var SPRITE_VER = '20261211flow1';
/* geom 은 그림 좌표(1200×675)로 적는다.
   floor    = 발이 디뎌도 되는 마루 영역(계단 턱·단상 아래 넓은 마루만)
   yFar/yNear = 마루의 먼 끝·가까운 끝(원근 크기 기준)
   seatHead = 어좌에 앉은 전하의 관(이름표·말풍선 자리), kingStand = 어좌에서 내려와 서는 마루 자리 */
var THEME = {
  id: 'anime', dir: 'assets/themes/anime/',
  geom: {
    floor: [[0, 338], [70, 336], [92, 349], [392, 349], [430, 326], [700, 310], [900, 308], [1080, 320], [1200, 337], [1200, 648], [0, 648]],
    /* 어좌 단·앉은 전하 바로 앞은 서지 않는다 — 정승이 전하를 가리지 않게 */
    keepOut: [{ x0: 45, x1: 465, y0: 80, y1: 508 }],
    yFar: 302, yNear: 648,
    seatHead: { x: 240, y: 162 },
    kingStand: { x: 620, y: 520 }
  }
};
function roomSrc() { return THEME.dir + 'room.jpg?v=' + SPRITE_VER; }
function seatedSrc() { return THEME.dir + 'room-seated.jpg?v=' + SPRITE_VER; }
function spriteSrc(id) {
  var key = (id === 'master') ? 'king-stand' : id;
  return THEME.dir + key + '.png?v=' + SPRITE_VER;
}
/* 걷기·집무·절 프레임 — b: 기본 대기, w1~w4: 3/4 측면 걷기 네 박자, read: 두루마리 읽기, bow: 읍/절 */
var ACTOR_FRAMES = ['b', 'w1', 'w2', 'w3', 'w4', 'read', 'bow'];
/* 네 박자 걷기 그림이 다 있는 캐릭터 — 없는 쪽은 있는 두 장만 쓴다(404 없이) */
var WALK4 = { sosin: 1, claude: 1, gemini: 1, muze: 1, doseungji: 1, king: 1 };
/* 절(-bow.png) 그림이 준비된 인물 — 없으면 정자세(b)+CSS 숙임으로 대신한다(404 없이).
   절 스프라이트를 만든 인물은 1 로 바꾼다. */
var BOW_FRAMES = { sosin: 1, claude: 1, gemini: 1, muze: 1, doseungji: 1 };
function hasBow(id) {
  if (id === 'master') return false;
  return !!BOW_FRAMES[id];
}
function walkSeq(id) {
  var key = (id === 'master') ? 'king' : id;
  return WALK4[key] ? ['w1', 'w2', 'w3', 'w4'] : ['w1', 'w2'];
}
/* 이 인물에 실제로 있는 프레임만 <img> 로 만든다 */
function frameList(id) {
  var out = ['b'], seq = walkSeq(id);
  for (var i = 0; i < seq.length; i++) if (out.indexOf(seq[i]) < 0) out.push(seq[i]);
  out.push('read');
  if (hasBow(id)) out.push('bow');
  return out;
}
function frameSrc(id, frame) {
  var key = (id === 'master') ? 'king' : id;
  if (frame === 'b') return (id === 'master') ? (THEME.dir + 'king-stand.png?v=' + SPRITE_VER) : (THEME.dir + key + '.png?v=' + SPRITE_VER);
  if (id === 'master' && frame === 'read') return THEME.dir + 'king-stand.png?v=' + SPRITE_VER;
  return THEME.dir + key + '-' + frame + '.png?v=' + SPRITE_VER;
}
function frameImgs(id) {
  return frameList(id).map(function (fr) {
    return '<img class="fr' + (fr === 'b' ? ' on' : '') + '" data-fr="' + fr + '" src="' + esc(frameSrc(id, fr)) +
      '" alt="" draggable="false" decoding="async">';
  }).join('');
}
function spriteImg(src, cls) {
  return '<img class="' + (cls || 'fig-img') + '" src="' + esc(src) + '" alt="" draggable="false" decoding="async">';
}

/* =====================================================================
   어전 무대 · 자율 배회 엔진
   ===================================================================== */
var Stage = (function () {
  var root = null, layer = null, tagLayer = null;
  var W = 0, H = 0;
  var actors = {};
  var lastT = 0, raf = null;
  var reduce = false;
  /* ---- 그림 좌표계 ----
     배경(room.jpg 1600×900)과 같은 16:9 를 그림 좌표 1200×675 로 쓴다.
     발은 마루 폴리곤(floor) 위에만 디디고, y 가 클수록 앞(가깝다). */
  var ART_W = 1200, ART_H = 675;   // 배경 이미지와 같은 16:9 (object-fit:cover 와 좌표 일치)
  var CHAR_H = 202;                                  // 캐릭터 키(그림 단위) — 어좌에 앉은 전하(앉은키 110)의 인간 체격에 맞춤
  var DEPTH_MIN = 0.70, DEPTH_MAX = 1.12;            // 뒤(어좌 쪽 y≈300) 141 ~ 앞(마루 끝 y≈630) 226
  var FLOOR = { poly: [], yFar: 0, yNear: 1 };       // 마루(그림 좌표)
  var KEEP_OUT = [];                                 // 서면 안 되는 자리(어좌 단·전하 앞)
  var SEAT_HEAD = { x: 283, y: 152 };                // 어좌에 앉은 전하의 관(그림 좌표)
  var STAND_SPOT = { x: 630, y: 604 };               // 어좌에서 내려와 마루에 서는 자리
  var FLOOR_CLIP = [];                               // 화면에 보이는 만큼만 잘라낸 마루
  var TAG_GUARD_PX = 46;                             // 마루 끝에서 이름표까지 남기는 화면 여백(px)
  var bgSeat = false;
  /* 다섯 신하가 서로 부딪히지 않게 두는 '개인 간격'(그림 좌표).
     예전에는 화면 픽셀 96px 고정이라, 폰(390px)에서는 그림 좌표 140px 이 되어
     마루 폭(340px 남짓)보다 커졌다 — 다섯이면 발 디딜 틈이 없어 매 프레임 서로 밀어냈다.
     그래서 그림 좌표로 재고, 마루가 좁으면 아래 keepScale() 로 함께 줄인다. */
  var KEEP_X = 118, KEEP_Y = 50;
  var KSCALE = 1;                                    // 화면 폭에 맞춘 간격 배율(measure 에서 다시 잰다)

  function applyGeom() {
    var g = THEME.geom;
    FLOOR.poly = g.floor;
    FLOOR.yFar = g.yFar; FLOOR.yNear = g.yNear;
    KEEP_OUT = g.keepOut || [];
    SEAT_HEAD = { x: g.seatHead.x, y: g.seatHead.y };
    STAND_SPOT = { x: g.kingStand.x, y: g.kingStand.y };
    var img = document.querySelector('.hall-img');
    if (img) img.src = roomSrc();
    var simg = document.querySelector('.hall-img-seat');
    if (simg) simg.src = seatedSrc();
    clipFloor();
  }
  var LINES = {
    master: ['으음…', '어명을 살펴보자', '차 한 잔 오너라', '누구 없느냐?', '허허, 좋구나', '오늘도 바쁘도다'],
    working: ['열일 중이옵니다', '어명 살피는 중…', '곧 올리겠사옵니다', '잠시만 기다리시옵소서'],
    idle: ['전하, 부르셨사옵니까?', '차 한 잔 하시지요', '네, 들었사옵니다', '오늘도 평안하시옵니까'],
    order: ['여봐라!', '이 일을 처리하거라!', '네가 맡거라!', '어명이니라!'],
    obey: ['네, 전하!', '명을 받들겠사옵니다', '즉시 하겠사옵니다', '분부대로 하겠사옵니다'],
    chat: ['자네 생각은 어떤가?', '이 안건 말이지…', '마루 바닥이 참 좋구먼', '차 한 잔 어떠신가', '어명이 하문을 내리셨네'],
    chatReply: ['좋은 생각이오', '그리 하시게나', '제 생각도 같사옵니다', '허허, 그렇지요', '잠시만 더 지켜보시지요'],
    chatWork: ['이 상소문 좀 돕게', '이 버전 어때 보이나?', '서류 정리가 끝나갑니더', '거의 다 되었사옵니다'],
    bow: ['명 받들겠사옵니다!', '분부 거행하겠사옵니다!', '아뢰오, 즉시 하겠사옵니다!', '어명대로 하겠사옵니다!']
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function measure() {
    if (!root) return;
    W = root.clientWidth || 0;
    H = root.clientHeight || 0;
    /* 화면 폭이 바뀌면 이름표 글자 크기도 바뀔 수 있으니 폭을 다시 잰다 */
    for (var aid in actors) actors[aid]._tagW = 0;
    var img = document.querySelector('.hall-img');
    if (img) img.style.objectPosition = (focusX() * 100).toFixed(1) + '% 50%';
    var simg = document.querySelector('.hall-img-seat');
    if (simg) simg.style.objectPosition = (focusX() * 100).toFixed(1) + '% 50%';
    clipFloor();
    KSCALE = computeKeepScale();
    settleActors();
  }

  /* 화면 크기가 바뀌어 마루가 줄어들면 서 있던 자리도 안쪽으로 다시 앉힌다 */
  function settleActors() {
    var poly = walkPoly();
    if (!poly || poly.length < 3) return;
    for (var id in actors) {
      var a = actors[id];
      if (!a || a.seated) continue;
      if (!pointInPoly(a.x, a.y, poly)) {
        var p = clampFloor(a.x, a.y);
        a.x = p.x; a.y = p.y;
        a._cx = null;
      }
      if (!pointInPoly(a.tx, a.ty, poly)) {
        var q = clampFloor(a.tx, a.ty);
        a.tx = q.x; a.ty = q.y;
      }
    }
  }

  /* 무대 그림 좌표 → 화면 좌표 (preserveAspectRatio slice, 세로 화면은 어좌(뒤 왼쪽)와 앞마루가 함께 보이게) */
  function focusX() {
    return (W && H && W < H * 1.05) ? 0.20 : 0.5;
  }
  function fit() {
    var sc = (W && H) ? Math.max(W / ART_W, H / ART_H) : 1;
    if (!sc) sc = 1;
    return { sc: sc, ox: (W - ART_W * sc) * focusX(), oy: (H - ART_H * sc) * 0.5 };
  }
  /* slice 로 잘려도 실제로 보이는 그림 영역(그림 좌표) */
  function visibleArt() {
    var f = fit();
    return {
      x0: clamp(-f.ox / f.sc, 0, ART_W),
      x1: clamp((W - f.ox) / f.sc, 0, ART_W),
      y0: clamp(-f.oy / f.sc, 0, ART_H),
      y1: clamp((H - f.oy) / f.sc, 0, ART_H)
    };
  }
  function artPoint(ax, ay) {
    var f = fit();
    return { x: f.ox + ax * f.sc, y: f.oy + ay * f.sc, s: f.sc };
  }
  function baseHeight() {
    var f = fit();
    /* 화면 폭과 무관하게 같은 비율 — 좁은 화면에서도 세로 여유(이름표·단상)를 지키려 1.06 */
    var boost = 1.0;
    return Math.max(18, CHAR_H * f.sc * boost);
  }

  /* ---------- 마루(폴리곤) 위 좌표 ---------- */
  function pointInPoly(x, y, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function nearestOnPoly(x, y, poly) {
    var best = null, bd = Infinity;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var ax = poly[j][0], ay = poly[j][1], bx = poly[i][0], by = poly[i][1];
      var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      var t = L2 ? (((x - ax) * dx + (y - ay) * dy) / L2) : 0;
      t = clamp(t, 0, 1);
      var px = ax + dx * t, py = ay + dy * t;
      var d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < bd) { bd = d; best = { x: px, y: py }; }
    }
    return best;
  }
  function centroid(poly) {
    var x = 0, y = 0;
    for (var i = 0; i < poly.length; i++) { x += poly[i][0]; y += poly[i][1]; }
    return { x: x / poly.length, y: y / poly.length };
  }
  function polyBBox(poly) {
    var b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (var i = 0; i < poly.length; i++) {
      b.x0 = Math.min(b.x0, poly[i][0]); b.x1 = Math.max(b.x1, poly[i][0]);
      b.y0 = Math.min(b.y0, poly[i][1]); b.y1 = Math.max(b.y1, poly[i][1]);
    }
    return b;
  }
  /* 폴리곤을 사각형으로 잘라낸다(Sutherland–Hodgman) — 세로 화면·데스크톱 크롭에 맞춰 */
  function clipPoly(poly, rect) {
    var edges = [
      function (p) { return p[0] >= rect.x0; },
      function (p) { return p[0] <= rect.x1; },
      function (p) { return p[1] >= rect.y0; },
      function (p) { return p[1] <= rect.y1; }
    ];
    var cut = [
      function (a, b) { var t = (rect.x0 - a[0]) / ((b[0] - a[0]) || 1e-6); return [rect.x0, a[1] + (b[1] - a[1]) * t]; },
      function (a, b) { var t = (rect.x1 - a[0]) / ((b[0] - a[0]) || 1e-6); return [rect.x1, a[1] + (b[1] - a[1]) * t]; },
      function (a, b) { var t = (rect.y0 - a[1]) / ((b[1] - a[1]) || 1e-6); return [a[0] + (b[0] - a[0]) * t, rect.y0]; },
      function (a, b) { var t = (rect.y1 - a[1]) / ((b[1] - a[1]) || 1e-6); return [a[0] + (b[0] - a[0]) * t, rect.y1]; }
    ];
    var out = poly.slice();
    for (var e = 0; e < 4; e++) {
      var inp = out; out = [];
      for (var i = 0; i < inp.length; i++) {
        var cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
        var ci = edges[e](cur), pi = edges[e](prev);
        if (ci) {
          if (!pi) out.push(cut[e](prev, cur));
          out.push(cur);
        } else if (pi) {
          out.push(cut[e](prev, cur));
        }
      }
      if (!out.length) return [];
    }
    return out;
  }
  /* 화면에 보이는 만큼만 남긴 마루 — 넘치면 인물이 잘려 보인다 */
  function clipFloor() {
    if (!FLOOR.poly || FLOOR.poly.length < 3) { FLOOR_CLIP = []; return; }
    var f = fit();
    var v = visibleArt();
    if (!W || !H) { FLOOR_CLIP = FLOOR.poly.slice(); return; }
    var base = baseHeight();
    var mx = (base * 0.9 / 2 + 8) / f.sc;
    var head = (base * 1.16) / f.sc;
    /* 아래쪽 여유 — 발밑 이름표(줄 높이 20px 안) + 그림자 + 숨 쉴 틈을 화면 픽셀로 확보.
       390×844 폰에서 마루 끝까지 걸어가도 발과 이름표가 무대 밖으로 나가지 않는다. */
    var guard = TAG_GUARD_PX;
    var rect = {
      x0: v.x0 + mx, x1: v.x1 - mx,
      y0: v.y0 + head, y1: v.y1 - guard / f.sc
    };
    if (rect.x0 >= rect.x1 || rect.y0 >= rect.y1) { FLOOR_CLIP = []; return; }
    FLOOR_CLIP = clipPoly(FLOOR.poly, rect);
  }
  function walkPoly() {
    return (FLOOR_CLIP && FLOOR_CLIP.length > 2) ? FLOOR_CLIP : FLOOR.poly;
  }
  /* 어좌 단·앉은 전하 앞 금지구역이면 그 앞(아래)으로 내보낸다 */
  function outOfKeepOut(x, y) {
    for (var i = 0; i < KEEP_OUT.length; i++) {
      var r = KEEP_OUT[i];
      if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) {
        y = r.y1 + 6;
        x = Math.min(Math.max(x, r.x0 + 8), r.x1 - 8);
      }
    }
    return { x: x, y: y };
  }
  function inKeepOut(x, y) {
    for (var i = 0; i < KEEP_OUT.length; i++) {
      var r = KEEP_OUT[i];
      if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return true;
    }
    return false;
  }
  function clampFloor(x, y) {
    var k = outOfKeepOut(x, y);
    x = k.x; y = k.y;
    var poly = walkPoly();
    if (!poly || poly.length < 3) return { x: x, y: y };
    if (pointInPoly(x, y, poly)) return { x: x, y: y };
    var p = nearestOnPoly(x, y, poly);
    if (!p) return { x: x, y: y };
    var c = centroid(poly);
    return { x: p.x + (c.x - p.x) * 0.03, y: p.y + (c.y - p.y) * 0.03 };
  }
  /* 마루 위 앞뒤 깊이(0=뒤, 1=앞) */
  function depthOf(y) {
    return clamp((y - FLOOR.yFar) / Math.max(1, FLOOR.yNear - FLOOR.yFar), 0, 1);
  }

  /* ---------- 다섯이 부딪히지 않고 지나가기 ---------- */

  /* 걸을 수 있는 마루의 가로·세로 길이로 간격 배율을 정한다.
     다섯 신하가 두 줄로 늘어서도 숨 쉴 틈이 남게 — 좁은 폰에서는 간격을 줄이고,
     넓은 화면에서는 원래 간격을 그대로 쓴다. */
  function computeKeepScale() {
    var poly = walkPoly();
    if (!poly || poly.length < 3) return 1;
    var b = polyBBox(poly);
    var w = Math.max(1, b.x1 - b.x0), h = Math.max(1, b.y1 - b.y0);
    var sx = w / (3.4 * KEEP_X);     // 가로로 세 칸 남짓
    var sy = h / (2.4 * KEEP_Y);     // 세로로 두 줄 남짓
    return clamp(Math.min(sx, sy), 0.55, 1);
  }
  /* 이 신하가 서 있을 때 몸이 닿지 않는 가로·세로 간격(그림 좌표) */
  function keepFor(a) {
    var d = 0.9 + 0.24 * depthOf(a ? a.y : FLOOR.yNear);   // 앞에 설수록 몸이 크다
    return { x: KEEP_X * KSCALE * d, y: KEEP_Y * KSCALE * d };
  }
  /* 그 자리에 서면 얼마나 여유가 있는가 — 마루 밖·어좌 금지구역이면 0.
     동료와의 거리와 마루 경계까지의 거리를 함께 본다. */
  function clearanceAt(a, x, y) {
    var poly = walkPoly();
    if (!poly || poly.length < 3) return 0;
    if (!pointInPoly(x, y, poly) || inKeepOut(x, y)) return 0;
    var best = 1e9;
    for (var oid in actors) {
      if (!a || oid === a.id) continue;
      var o = actors[oid];
      if (!o || o.seated) continue;
      var ddx = o.x - x, ddy = (o.y - y) * 1.3;
      var d = Math.sqrt(ddx * ddx + ddy * ddy);
      if (d < best) best = d;
    }
    var p = nearestOnPoly(x, y, poly);
    var bd = p ? Math.sqrt((p.x - x) * (p.x - x) + (p.y - y) * (p.y - y)) : 0;
    return Math.min(best, bd * 1.6);
  }
  /* 진행 방향이 마루 밖·금지구역으로 향하면 안쪽으로 방향을 틀어 준다 */
  function avoidWalls(a, dx, dy, k) {
    var poly = walkPoly();
    if (!poly || poly.length < 3) return { x: dx, y: dy };
    var probe = Math.max(24, (k ? k.y : KEEP_Y) * 0.85);
    for (var i = 0; i < 6; i++) {
      var turn = Math.ceil(i / 2) * (Math.PI / 6) * (i % 2 ? -1 : 1);
      var c = Math.cos(turn), s = Math.sin(turn);
      var tx = dx * c - dy * s, ty = dx * s + dy * c;
      if (pointInPoly(a.x + tx * probe, a.y + ty * probe, poly) &&
          !inKeepOut(a.x + tx * probe, a.y + ty * probe)) return { x: tx, y: ty };
    }
    return { x: dx, y: dy };
  }
  /* 걸어갈 방향 — 목표 쪽으로 가되, 앞을 가로막는 동료는 뒤로 밀지 않고
     진행 방향의 수직(접선)으로 비켜 스쳐 지나간다. */
  function steerDir(a, ux, uy) {
    var k = keepFor(a);
    var ax = 0, ay = 0;
    for (var oid in actors) {
      if (oid === a.id) continue;
      var o = actors[oid];
      if (!o || o.seated) continue;
      var rx = o.x - a.x, ry = o.y - a.y;
      if (Math.abs(rx) > k.x * 2.6 || Math.abs(ry) > k.y * 3.2) continue;
      var jx = Math.abs(rx) / k.x, jy = Math.abs(ry) / (k.y * 1.05);
      var j = jx > jy ? jx : jy;                     // 1 이면 몸이 닿는 거리
      if (j >= 2.4) continue;
      var near = (2.4 - j) / 2.4;                    // 가까울수록 1 에 가깝다
      var w = Math.min(1, Math.max(0, (1.35 - j) / 1.35));
      var ahead = rx * ux + ry * uy;                 // 내 진행 방향으로 앞쪽(+)
      if (ahead > -k.y * 0.35) {
        /* 앞쪽 동료 — 옆으로 흐르게 한다 */
        var cross = ux * ry - uy * rx;               // 동료가 내 오른쪽(+)/왼쪽(-)
        var sgn;
        if (Math.abs(cross) > k.x * 0.22) sgn = cross > 0 ? -1 : 1;
        else {
          /* 정면으로 마주 봄 — 비어 있는 쪽으로 서로 갈라진다 */
          var left = clearanceAt(a, a.x - uy * k.x * 1.1, a.y + ux * k.x * 1.1);
          var right = clearanceAt(a, a.x + uy * k.x * 1.1, a.y - ux * k.x * 1.1);
          sgn = left >= right ? -1 : 1;
        }
        ax += -uy * sgn * w * 1.55;
        ay += ux * sgn * w * 1.55;
      } else {
        /* 뒤에서 따라오는 동료 — 잠깐 앞으로 서둘러 자리를 비켜 준다 */
        ax += ux * w * 0.55;
        ay += uy * w * 0.55;
      }
      /* 어느 쪽이든 몸이 가까우면 살짝 비켜서는 힘 — 맞부딪히기 전에 미리 떨어진다 */
      ax += (a.x - o.x) / (k.x * 2.4) * near * 1.4;
      ay += (a.y - o.y) / (k.y * 2.4) * near * 1.1;
    }
    var dx = ux + ax, dy = uy + ay;
    var L = Math.sqrt(dx * dx + dy * dy);
    if (L < 1e-4) return avoidWalls(a, ux, uy, k);
    return avoidWalls(a, dx / L, dy / L, k);
  }
  /* 몸이 거의 닿을 만큼 마주치면 한 사람만 걸음을 늦춰 길을 비켜 준다(양보).
     둘 다 멈추지 않게 순번은 이름으로 정해 두고, 늦춘 속도도 끼임으로 오인하지 않을 만큼은 낸다. */
  function yieldTo(a, ux, uy) {
    var k = keepFor(a);
    var give = 1;
    for (var oid in actors) {
      if (oid === a.id) continue;
      var o = actors[oid];
      if (!o || o.seated) continue;
      var rx = o.x - a.x, ry = o.y - a.y;
      var jx = Math.abs(rx) / k.x, jy = Math.abs(ry) / (k.y * 1.05);
      var j = jx > jy ? jx : jy;
      if (j > 0.62) continue;
      if (rx * ux + ry * uy < -k.y * 0.2) continue;   // 뒤에 있으면 그냥 간다
      if (!o.walking) { give = Math.min(give, 0.5); continue; }
      if (a.id < (o.id || '')) continue;              // 내가 먼저 — 저쪽이 비켜 준다
      give = Math.min(give, 0.3);
    }
    return give;
  }
  /* 몸이 겹쳤을 때의 마지막 정리 — 한 프레임에 조금씩만, 덜 겹친 축으로 민다.
     예전처럼 축마다 힘을 크게 주면 두 사람이 매 프레임 서로를 튕겨 진동했다. */
  function resolveCrowd(dt) {
    var list = [];
    for (var id in actors) { var a = actors[id]; if (a && !a.seated) list.push(a); }
    var cap = Math.min(9, 55 * dt);                 // 프레임당·한 쌍당 최대 이동(그림 좌표) — 밀어붙여 튕기는 일이 없게
    var start = list.map(function (a) { return { x: a.x, y: a.y }; });
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var A = list[i], B = list[j];
        var ka = keepFor(A), kb = keepFor(B);
        var kx = (ka.x + kb.x) / 2, ky = (ka.y + kb.y) / 2;
        var dx = B.x - A.x, dy = B.y - A.y;
        var ox = kx - Math.abs(dx), oy = ky - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;             // 몸이 떨어져 있다
        /* 깊이 겹쳤을 때만 조금 더 세게 — 살짝 스치는 정도는 그대로 둔다 */
        var pen = ox / kx < oy / ky ? ox / kx : oy / ky;
        var move = Math.min(Math.min(ox, oy), pen > 0.45 ? Math.min(30, 200 * dt) : cap);
        if (move < 0.02) continue;
        /* 걷는 사람이 비켜 가는 것이 먼저다 — 서 있는 신하는 밀리지 않아 구석으로 흘러가지 않는다 */
        var wa = A.walking ? 1 : 0, wb = B.walking ? 1 : 0;
        if (!wa && !wb) { wa = 0.5; wb = 0.5; }
        var tot = wa + wb;
        var sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1;
        if (ox <= oy) {
          A.x -= sx * move * (wa / tot); B.x += sx * move * (wb / tot);
        } else {
          A.y -= sy * move * (wa / tot); B.y += sy * move * (wb / tot);
        }
      }
    }
    for (var n = 0; n < list.length; n++) {
      /* 여러 쌍에 둘러싸여도 한 프레임에 밀려나는 거리는 묶어 둔다 — 툭 튀어 보이지 않게 */
      var mdx = list[n].x - start[n].x, mdy = list[n].y - start[n].y;
      var mlen = Math.sqrt(mdx * mdx + mdy * mdy);
      var lim = Math.max(2.4, 150 * dt);
      if (mlen > lim) {
        list[n].x = start[n].x + mdx / mlen * lim;
        list[n].y = start[n].y + mdy / mlen * lim;
      }
      var q = clampFloor(list[n].x, list[n].y);
      list[n].x = q.x; list[n].y = q.y;
    }
  }
  /* 걸음이 막혔을 때 옆으로 한 걸음 비켜서는 길목 — 그 뒤 원래 목적지로 이어 간다 */
  function sidestep(a) {
    var dx = a.tx - a.x, dy = a.ty - a.y;
    var L = Math.sqrt(dx * dx + dy * dy);
    if (L < 1) return false;
    var ux = dx / L, uy = dy / L;
    var px = -uy, py = ux;                           // 진행 방향의 수직
    var k = keepFor(a);
    var len = Math.max(k.x * 0.8, Math.min(k.x * 1.5, L * 0.55));
    var opts = [
      clampFloor(a.x + px * len, a.y + py * len),
      clampFloor(a.x - px * len, a.y - py * len)
    ];
    var best = null, bestS = -1e9;
    for (var i = 0; i < opts.length; i++) {
      var s = clearanceAt(a, opts[i].x, opts[i].y);
      /* 비켜선 자리에서 목적지 쪽으로 조금이라도 나아가는 쪽 */
      s += ((opts[i].x - a.x) * ux + (opts[i].y - a.y) * uy) * 0.12;
      if (s > bestS) { bestS = s; best = opts[i]; }
    }
    if (!best || bestS <= 1) return false;
    a.path = [best, { x: a.tx, y: a.ty }];
    a.tx = best.x; a.ty = best.y;
    a.progT = 0; a.progX = a.x; a.progY = a.y;
    return true;
  }

  function boot() {
    root = document.getElementById('palace');
    layer = document.getElementById('stageActors');
    tagLayer = document.getElementById('tagLayer');
    if (!root || !layer) return;
    applyGeom();
    measure();
    try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduce = false; }
    root.addEventListener('click', onRootClick);
    var jb = document.getElementById('jumpBtn');
    if (jb) jb.addEventListener('click', function (e) {
      e.stopPropagation();
      var a = actors.master;
      if (!a) return;
      if (a.seated) {
        a.seated = false;
        a.el.classList.remove('seated');
        a.x = STAND_SPOT.x; a.y = STAND_SPOT.y; a.face = 1;
        a.returnAt = nowMs() + 9000;
      }
      startJump(a, true);
    });
    var ob = document.getElementById('orderBtn');
    if (ob) ob.addEventListener('click', function (e) { e.stopPropagation(); command(null, null, 2400, true); });
    var tb = document.getElementById('throneBtn');
    if (tb) tb.addEventListener('click', function (e) { e.stopPropagation(); toThrone(); });
    lastT = nowMs();
    raf = requestAnimationFrame(tick);
  }

  function create(d) {
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'actor' + (d.id === 'master' ? ' master seated' : '');
    if (hasBow(d.id)) el.classList.add('bow-sprite');
    el.setAttribute('data-actor', d.id);
    el.innerHTML =
      '<span class="shadow"></span>' +
      '<span class="body">' +
        '<span class="fig fig-stand">' + frameImgs(d.id) + '</span>' +
        '<span class="bubble"></span>' +
        '<span class="bubble task"></span>' +
      '</span>';
    /* 이름표는 인물 위 별도 레이어에 붙여 앞사람 몸에 가리지 않게 */
    var tagEl = document.createElement('span');
    tagEl.className = 'name-tag' + (d.id === 'master' ? ' master-tag' : '');
    tagEl.innerHTML = '<i class="dot"></i><b class="nm">' + esc(d.name) + '</b>';
    if (tagLayer) tagLayer.appendChild(tagEl);
    layer.appendChild(el);
    var bestX = 0, bestY = 0, bestD = -1;
    for (var gi = 0; gi < 10; gi++) {
      var gsp = pickSpot(d.room, d.id);
      var gx = gsp.x, gy = gsp.y;
      var gd = 1e9;
      for (var oid2 in actors) {
        if (actors[oid2].seated) continue;
        var ddx = actors[oid2].x - gx, ddy = (actors[oid2].y - gy) * 1.3;
        var od = Math.sqrt(ddx * ddx + ddy * ddy);
        if (od < gd) gd = od;
      }
      if (gd > bestD) { bestD = gd; bestX = gx; bestY = gy; }
    }
    var a = {
      id: d.id, name: d.name, status: d.status, room: d.room,
      seated: d.id === 'master', wantSeat: false, pointing: false,
      x: bestX,
      y: bestY,
      tx: 0, ty: 0, face: 1,
      walking: false, jumpT: 0, jumpDur: 0.6, jumpY: 0,
      frame: 'b', frameT: 0, frameIx: 0,
      moved: 0, dirX: 0,
      next: nowMs() + tempoOf(d.id).first,
      returnAt: 0, bubUntil: 0,
      h: 0, w: 0, sig: d.sig, el: el,
      body: el.querySelector('.body'),
      bubble: el.querySelector('.bubble'),
      taskBubble: el.querySelector('.bubble.task'),
      taskText: '',
      shadow: el.querySelector('.shadow'),
      dot: tagEl.querySelector('.dot'),
      nameEl: tagEl.querySelector('.nm'),
      nameElS: null,
      tagEl: tagEl,
      pointTimer: null
    };
    if (a.seated) { a.x = STAND_SPOT.x; a.y = STAND_SPOT.y; }
    a.tx = a.x; a.ty = a.y;
    if (!a.seated) {
      var p0 = clampFloor(a.x, a.y); a.x = p0.x; a.y = p0.y;
      /* 새로 들어온 신하가 이미 선 사람과 겹치지 않게 자리를 다듬는다 */
      for (var pass = 0; pass < 14; pass++) {
        var moved = false, kk = keepFor(a);
        for (var oid3 in actors) {
          var ob = actors[oid3];
          if (!ob || ob.seated) continue;
          var ddx3 = a.x - ob.x, ddy3 = a.y - ob.y;
          if (Math.abs(ddx3) < kk.x && Math.abs(ddy3) < kk.y) {
            a.x += (ddx3 >= 0 ? 1 : -1) * Math.min(kk.x - Math.abs(ddx3) + 3, kk.x * 0.6);
            a.y += (ddy3 >= 0 ? 1 : -1) * Math.min(kk.y * 0.3, 14);
            moved = true;
          }
        }
        if (!moved) break;
        var pp = clampFloor(a.x, a.y); a.x = pp.x; a.y = pp.y;
      }
      a.tx = a.x; a.ty = a.y;
    }
    setTask(a, d.task);
    return a;
  }

  function setTask(a, task) {
    if (!a || !a.taskBubble) return;
    task = task || '';
    if (a.taskText === task) return;
    a.taskText = task;
    a.taskBubble.textContent = task;
    a.taskBubble.classList.toggle('show', !!task);
    a.el.classList.toggle('has-task', !!task);
  }

  function setFrameSprites(a) {
    if (!a || !a.el) return;
    var box = a.el.querySelector('.fig');
    if (!box) return;
    /* 그 인물에 있는 프레임만 다시 만든다(없는 파일 404 방지) */
    box.innerHTML = frameImgs(a.id);
    a.el.classList.toggle('bow-sprite', hasBow(a.id));
    var cur = a.frame || 'b';
    var fEls = box.querySelectorAll('img');
    for (var i = 0; i < fEls.length; i++) {
      fEls[i].classList.toggle('on', fEls[i].getAttribute('data-fr') === cur);
    }
    a._fr = cur;
  }
  function sync(list) {
    if (!root) return;
    var seen = {};
    list.forEach(function (d) {
      seen[d.id] = 1;
      var a = actors[d.id];
      if (!a) { actors[d.id] = create(d); return; }
      if (a.name !== d.name) {
        a.name = d.name;
        if (a.nameEl) a.nameEl.textContent = d.name;
        a._tagW = 0;
      }
      a.status = d.status;
      /* 집무 중인 신하 머리 위에 지금 하는 일을 늘 띄워 둔다 */
      setTask(a, d.task);
      if (a.room !== d.room) {
        a.room = d.room;
        if (!a.walking && !a.seated && d.id !== 'master') wanderOn(a);
      }
      if (a.sig !== d.sig) {
        a.sig = d.sig;
        setFrameSprites(a);
        if (d.img) a.el.setAttribute('data-sprite', d.img);
      }
      a.el.setAttribute('aria-label', d.name + ' · ' + (a.seated ? '어좌에 앉음' : statusLabel(d.status)));
      a.el.title = d.name + ' · ' + (a.seated ? '어좌에 앉음' : statusLabel(d.status));
    });
    Object.keys(actors).forEach(function (id) {
      if (!seen[id]) {
        var el = actors[id].el;
        if (el && el.parentNode) el.parentNode.removeChild(el);
        var tg = actors[id].tagEl;
        if (tg && tg.parentNode) tg.parentNode.removeChild(tg);
        delete actors[id];
      }
    });
  }

  function goTo(a, x, y) {
    var p = separate(a, x, y);
    a.path = routeVia(a.x, a.y, p.x, p.y, a.id);
    a.tx = a.path[0].x;
    a.ty = a.path[0].y;
    a.walking = true;
    a.toWindow = false;
    a.progT = 0; a.progX = a.x; a.progY = a.y;
    a.jamT = 0; a.sideN = 0;
  }

  /* 선분이 사각형(금지구역)을 지나는가 — Liang·Barsky */
  function segHitsRect(x0, y0, x1, y1, r) {
    var t0 = 0, t1 = 1, dx = x1 - x0, dy = y1 - y0;
    var p = [-dx, dx, -dy, dy];
    var q = [x0 - r.x0, r.x1 - x0, y0 - r.y0, r.y1 - y0];
    for (var i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-6) { if (q[i] < 0) return false; continue; }
      var t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
      else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  }
  /* 어좌 앞을 가로지르지 않게 — 단 앞쪽을 돌아가는 길목을 하나 끼운다.
     다섯이 같은 길목으로 몰려 서로 부딪히지 않게, 신하마다 돌아가는 깊이를 조금씩 달리한다. */
  function routeVia(x0, y0, x1, y1, id) {
    var dest = { x: x1, y: y1 };
    var off = 0;
    if (id) for (var c = 0; c < id.length; c++) off += id.charCodeAt(c);
    off = off % 3;
    for (var i = 0; i < KEEP_OUT.length; i++) {
      var r = KEEP_OUT[i];
      if (!segHitsRect(x0, y0, x1, y1, r)) continue;
      var wy = r.y1 + 24 + off * 11;
      if (wy > FLOOR.yNear - 20) wy = r.y1 - 30 - off * 9;
      var wx = Math.min(Math.max((x0 + x1) / 2 + (off - 1) * 24, r.x0 + 18), r.x1 - 18);
      return [{ x: wx, y: wy }, dest];
    }
    return [dest];
  }

  /* 다른 신하가 서 있는 바로 그 자리로는 가지 않는다 — 두 사람이 겹쳐 서면 이름표까지 겹친다.
     비켜날 때는 사방 중 가장 조금만 움직이는 쪽을 고른다(예전에는 무조건 옆으로 밀어 벽구석으로 몰렸다). */
  function separate(a, x, y) {
    var k = keepFor(a);
    for (var id in actors) {
      if (id === a.id) continue;
      var o = actors[id];
      if (!o || o.seated) continue;
      var dx = x - o.x, dy = y - o.y;
      if (Math.abs(dx) >= k.x || Math.abs(dy) >= k.y) continue;
      var needX = k.x - Math.abs(dx) + 8, needY = k.y - Math.abs(dy) + 8;
      var sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1;
      var cands = [
        { x: x + sx * needX, y: y }, { x: x - sx * needX, y: y },
        { x: x, y: y + sy * needY }, { x: x, y: y - sy * needY }
      ];
      var poly = walkPoly(), best = null, bestS = -1e9;
      for (var i = 0; i < cands.length; i++) {
        var p = clampFloor(cands[i].x, cands[i].y);
        if (!pointInPoly(p.x, p.y, poly)) continue;
        var s = clearanceAt(a, p.x, p.y);
        if (s > bestS) { bestS = s; best = p; }
      }
      if (best) { x = best.x; y = best.y; }
    }
    return clampFloor(x, y);
  }

  /* 저마다 다른 박자 — 출발 시각·걸음 속도·프레임 간격·멈춤 길이를 서로 다르게 둔다.
     speed(그림 좌표 px/초)와 frameMs(걸음 한 장)의 비율을 보폭에 맞춰, 발이 바닥에서 미끄러지지 않게 한다. */
  var TEMPO = {
    sosin:  { first: 300, speed: 88, frameMs: 220, stopMin: 1.4, stopVar: 0.5 },
    claude: { first: 1100, speed: 78, frameMs: 216, stopMin: 1.6, stopVar: 0.5 },
    gemini: { first: 2100, speed: 95, frameMs: 196, stopMin: 1.2, stopVar: 0.7 },
    muze:   { first: 1600, speed: 84, frameMs: 228, stopMin: 1.5, stopVar: 0.6 },
    doseungji: { first: 1250, speed: 90, frameMs: 236, stopMin: 1.7, stopVar: 0.5 },
    master: { first: 900, speed: 132, frameMs: 208, stopMin: 3.6, stopVar: 1.4 }
  };
  function tempoOf(id) { return TEMPO[id] || { first: 900 + Math.random() * 2500, speed: 96, frameMs: 240, stopMin: 3.0, stopVar: 1.2 }; }
  /* 걷기 프레임 위상 — 같은 순간에 같은 발이 나오지 않게 */
  var FRAME_PHASE = { sosin: 0, claude: 2, gemini: 1, muze: 3, doseungji: 1, master: 0 };
  /* 세 정승 모두 어전 마루 전체를 자유롭게 오간다 — 왼쪽·가운데·오른쪽·앞·뒤·창가 어디든.
     고정된 자리(레인·앞뒤 구역)는 두지 않고, 다른 이와 겹치지 않는 자리를 골라 걸어간다. */
  function pickSpot(room, id) {
    var poly = walkPoly();
    if (!poly || poly.length < 3) return { x: STAND_SPOT.x, y: STAND_SPOT.y };
    var b = polyBBox(poly);
    var others = [];
    for (var oid in actors) {
      if (oid === id) continue;
      var o = actors[oid];
      if (!o || o.seated) continue;
      others.push(o);
    }
    var best = null, bestD = -1e9;
    /* 몸이 닿지 않는 간격 — 화면이 좁으면 keepScale 이 함께 줄인다 */
    var kx = KEEP_X * KSCALE, ky = KEEP_Y * KSCALE;
    /* 마루를 네 칸 × 두 줄(8칸)로 나눠, 이미 사람이 선 칸은 피한다 —
       다섯 신하가 한쪽 구석에 몰려 서지 않고 마루 전체에 흩어지게. */
    var COLS = 4, ROWS = 2;
    var occ = [0, 0, 0, 0, 0, 0, 0, 0];
    var bw = Math.max(1, b.x1 - b.x0), bh = Math.max(1, b.y1 - b.y0);
    others.forEach(function (o) {
      var cc = Math.min(COLS - 1, Math.floor((o.x - b.x0) / bw * COLS));
      var rr = Math.min(ROWS - 1, Math.floor((o.y - b.y0) / bh * ROWS));
      occ[rr * COLS + cc] += 1;
    });
    for (var i = 0; i < 72; i++) {
      var x = b.x0 + Math.random() * bw;
      var y = b.y0 + Math.random() * bh;
      if (!pointInPoly(x, y, poly)) continue;
      if (inKeepOut(x, y)) continue;
      var d = 1e9;
      for (var j = 0; j < others.length; j++) {
        var dx = others[j].x - x, dy = (others[j].y - y) * 1.3;
        var dd = Math.sqrt(dx * dx + dy * dy);
        if (dd < d) d = dd;
      }
      var cc2 = Math.min(COLS - 1, Math.floor((x - b.x0) / bw * COLS));
      var rr2 = Math.min(ROWS - 1, Math.floor((y - b.y0) / bh * ROWS));
      var here = occ[rr2 * COLS + cc2];
      /* 마루 가장자리에 붙은 자리는 조금 불리하게 — 끼일 구석을 고르지 않는다 */
      var edge = Math.min(x - b.x0, b.x1 - x) / Math.max(1, kx);
      var score = d - here * kx * 1.25 + Math.min(edge, 1.5) * 26;
      if (score > bestD) { bestD = score; best = { x: x, y: y }; }
      /* 다른 이와 넉넉히 떨어졌고 아무도 없는 칸이면 바로 그 자리로 */
      if (d > kx * 1.9 + ky * 0.6 && here === 0) return { x: x, y: y };
    }
    if (best) return best;
    var c = centroid(poly);
    return clampFloor(c.x, c.y);
  }

  /* 오른쪽 창가의 햇살 드는 마루 — 가끔 여기까지 걸어가 바깥을 바라본다 */
  var WINDOW_SPOT = { x: 1024, y: 404 };
  function windowSpot() {
    var w = WINDOW_SPOT;
    var poly = walkPoly();
    /* 폰처럼 창가가 화면 밖으로 잘린 화면에서는 가지 않는다 —
       억지로 당겨 오면 두 정승이 같은 끝자리에 겹쳐 선다. */
    if (!poly || poly.length < 3 || !pointInPoly(w.x, w.y, poly)) return null;
    return clampFloor(w.x, w.y);
  }

  function wanderOn(a) {
    /* 여러 후보 중 다른 이들과 멀고, 다른 정승이 걸어가는 방향과 겹치지 않는 자리로 */
    var others = [];
    for (var oid in actors) {
      if (oid === a.id) continue;
      var o = actors[oid];
      if (o.seated) continue;
      others.push(o);
    }
    /* 가끔은 오른쪽 창가까지 걸어가 잠시 바깥을 바라본다 */
    if (Math.random() < 0.34) {
      var wsp = windowSpot();
      var farW = wsp ? Math.abs(wsp.x - a.x) + Math.abs(wsp.y - a.y) * 0.8 : 0;
      var busy = false;
      if (wsp) for (var wid in actors) {
        if (wid === a.id) continue;
        var wb = actors[wid];
        if (!wb || wb.seated) continue;
        if (Math.abs(wb.x - wsp.x) + Math.abs(wb.y - wsp.y) * 0.8 < 130) busy = true;
      }
      if (wsp && farW > 140 && !busy) {
        goTo(a, wsp.x, wsp.y);
        a.toWindow = true;
        return startedWalk(a);
      }
    }
    var best = null, bestScore = -1e9;
    var kx = KEEP_X * KSCALE;
    for (var i = 0; i < 9; i++) {
      var sp = pickSpot(a.room, a.id);
      var d = 1e9;
      for (var j = 0; j < others.length; j++) {
        var oo = others[j];
        var ddx = oo.x - sp.x, ddy = (oo.y - sp.y) * 1.25;
        var dd = Math.sqrt(ddx * ddx + ddy * ddy);
        if (dd < d) d = dd;
      }
      var score = d;
      /* 길목에서 마주칠 사람 바로 앞자리는 고르지 않는다 — 다섯이라 서로 스치기 쉽다 */
      if (d < kx * 1.45) score -= 420;
      else if (d < kx * 2.05) score -= 160;
      var dirMe = sp.x - a.x;
      for (var k = 0; k < others.length; k++) {
        var m = others[k];
        if (m.walking) {
          var dirO = m.tx - m.x;
          /* 같은 방향으로 나란히 몰리지 않게, 같은 목적지도 피한다 */
          if (Math.abs(dirO) > 10 && dirO * dirMe > 0) score -= 220;
          if (Math.abs(m.tx - sp.x) < kx * 1.3) score -= 200;
          /* 지금 걸어가는 이와 같은 쪽으로 또 나서지 않는다 */
          if (dirO > 10 && dirMe > 40) score -= 420;
          if (dirO < -10 && dirMe < -40) score -= 420;
        }
      }
      /* 한 번에 너무 멀리 가지는 않는다 — 걷다가 멈춰 서고 다시 걷는 리듬 */
      var travel = Math.abs(sp.x - a.x) + Math.abs(sp.y - a.y) * 0.8;
      if (travel > 430) score -= (travel - 430) * 1.4;
      if (travel < 110) score -= 70;
      score += Math.min(90, travel * 0.35);
      if (score > bestScore) { bestScore = score; best = sp; }
    }
    if (!best) return false;
    goTo(a, best.x, best.y);
    return startedWalk(a);
  }

  /* 걸음이 실제로 시작됐는지 — 제자리 목적지라 바로 멈추는 경우를 걸러 낸다 */
  function startedWalk(a) {
    if (!a || !a.walking) return false;
    return (Math.abs(a.tx - a.x) + Math.abs(a.ty - a.y)) > 6;
  }

  /* 가까이 있는 동료 — 마주 보고 한마디 주고받을 상대 */
  function nearMate(a) {
    var best = null, bd = 120;
    for (var id in actors) {
      if (id === a.id || id === 'master') continue;
      var o = actors[id];
      if (o.seated || o.walking) continue;
      var ddx = o.x - a.x, ddy = (o.y - a.y) * 0.7;
      var d = Math.sqrt(ddx * ddx + ddy * ddy);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  /* 두 정승이 마주 서서 한마디 — 가끔 서로 근처에서 말풍선을 주고받는다 */
  function chatPair(a, b) {
    if (!a || !b) return;
    a.face = b.x < a.x ? -1 : 1;
    b.face = a.x < b.x ? -1 : 1;
    var talk = a.status === 'working' || b.status === 'working' ? LINES.chatWork : LINES.chat;
    var reply = pick(LINES.chatReply);
    say(a, pick(talk), 2400, true);
    setTimeout(function () {
      if (!actors[b.id]) return;
      say(b, reply, 2400, true);
    }, 1150);
  }

  function startJump(a, force) {
    if (!a || a.jumpT > 0 || a.seated) return;
    if (reduce && !force) return;
    a.jumpT = 0.0001;
    a.jumpDur = 0.56 + Math.random() * 0.08;
  }

  function say(a, text, ms, force, multi) {
    if (!a || !a.bubble) return;
    if (!force) {
      var t0 = nowMs();
      for (var oid in actors) {
        if (oid !== a.id && actors[oid].bubUntil > t0) return;
      }
    }
    a.bubble.textContent = text;
    a.bubble.classList.toggle('multi', !!multi);
    a.bubble.classList.add('show');
    a.bubUntil = nowMs() + (ms || 2600);
  }

  /* 손가락 지시 — doBow 가 참이면 지목받은 그 한 사람만 어좌를 향해 깊이 절한다 */
  function command(targetId, line, ms, doBow) {
    var a = actors.master;
    if (!a) return;
    a.pointing = true;
    a.el.classList.add('pointing');
    if (a.pointTimer) clearTimeout(a.pointTimer);
    a.pointTimer = setTimeout(function () {
      a.pointing = false;
      a.el.classList.remove('pointing');
    }, 3000);
    say(a, line || pick(LINES.order), ms || 2400, true);
    var target = (targetId && targetId !== 'master' && actors[targetId]) ? actors[targetId] : (actors.sosin || nearest(a));
    if (!target) return;
    if (a.seated) a.face = target.x < SEAT_HEAD.x ? -1 : 1;
    else a.face = target.x < a.x ? -1 : 1;
    setTimeout(function () {
      if (!actors[target.id]) return;
      target.face = (a.seated ? SEAT_HEAD.x : a.x) < target.x ? -1 : 1;
      if (doBow && !target.seated) {
        /* 걸음을 멈추고 어좌 쪽을 바라보며 2.6초 절 — 다른 정승들은 그대로 걷는다 */
        target.walking = false;
        target.jumpT = 0; target.jumpY = 0;
        target.face = target.x < SEAT_HEAD.x ? -1 : 1;
        target.bowUntil = nowMs() + 2800;
        target.next = nowMs() + 3600;
        target.el.classList.add('bowing');
        clearTimeout(target._bowT);
        target._bowT = setTimeout(function () { if (target.el) target.el.classList.remove('bowing'); }, 2800);
        say(target, pick(LINES.bow), 2500, true);
      } else {
        startJump(target, true);
        say(target, pick(LINES.obey), 1900, true);
      }
    }, 300);
  }

  /* 전하 지시: 어명 내용을 전하 머리 위 말풍선에 띄운다 */
  function order(text, targetId) {
    var a = actors.master;
    if (!a) return;
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length > 26) t = t.slice(0, 26) + '…';
    command(targetId || 'sosin', '\uD83D\uDCDC ' + t, 6200, true);
  }

  /* 완료 연출: 담당 신하가 점프하며 '아뢰오!! … 완료했사옵니다!' */
  function done(id, title) {
    var a = actors[id];
    if (!a) return;
    var t = String(title || '').replace(/\s+/g, ' ').trim();
    if (t.length > 18) t = t.slice(0, 18) + '…';
    startJump(a, true);
    say(a, '아뢰오!! ' + t + ' 완료했사옵니다!', 5200, true);
  }

  function nearest(a) {
    var best = null, bd = 9;
    for (var id in actors) {
      if (id === 'master') continue;
      var o = actors[id];
      var d = Math.abs(o.x - a.x) + Math.abs(o.y - a.y) * 0.3;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function react(id) {
    /* 전하를 누를 때도 어좌 앞에서 신하가 어좌를 향해 깊이 절한다 */
    if (id === 'master') { command(null, null, 2400, true); return; }
    var a = actors[id];
    if (!a) return;
    var nm = a.name || '그대';
    command(id, pick([nm + ', 이리 오너라!', nm + ', 네가 맡거라!', '여봐라, ' + nm + '!']), 2400, true);
  }

  function seatNow(a) {
    a.seated = true;
    a.wantSeat = false;
    a.walking = false;
    a.jumpT = 0;
    a.jumpY = 0;
    a.el.classList.add('seated');
    a.el.setAttribute('aria-label', a.name + ' · 어좌에 앉음');
  }

  function toThrone() {
    var a = actors.master;
    if (!a) return;
    if (a.seated) { say(a, '이미 어좌에 앉아 있노라', 1900, true); return; }
    a.wantSeat = true;
    goTo(a, STAND_SPOT.x, STAND_SPOT.y);
    say(a, '어좌로 돌아가겠노라', 1600, true);
  }

  /* 어좌에 앉았을 때만 room-seated(전하가 그림 속에 앉아 있는 배경)로 부드럽게 갈아입는다 */
  function setSeatBg(on) {
    on = !!on;
    if (bgSeat === on) return;
    bgSeat = on;
    var art = root ? root.querySelector('.hall-art') : null;
    if (art) art.classList.toggle('seat-on', on);
  }

  function ripple(x, y) {
    if (!root) return;
    var s = document.createElement('span');
    s.className = 'ripple';
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    root.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 720);
  }

  function onRootClick(e) {
    if (e.target.closest('.stage-hud')) return;
    var el = e.target.closest('[data-actor]');
    if (el) { react(el.getAttribute('data-actor')); return; }
    var r = root.getBoundingClientRect();
    var f = fit();
    var gx = (e.clientX - r.left - f.ox) / f.sc;
    var gy = (e.clientY - r.top - f.oy) / f.sc;
    var np = clampFloor(gx, gy);
    ripple(e.clientX - r.left, e.clientY - r.top);
    var a = actors.master;
    if (!a) return;
    if (a.seated) {
      a.seated = false;
      a.el.classList.remove('seated');
      a.x = STAND_SPOT.x; a.y = STAND_SPOT.y;
    }
    a.face = np.x < a.x ? -1 : 1;
    goTo(a, np.x, np.y);
    a.returnAt = nowMs() + 9000;
  }

  function kingGoTo(roomId) {
    var a = actors.master;
    if (!a || a.seated) return;
    var sp = pickSpot(roomId === 'throne' ? 'hall' : roomId, 'master');
    goTo(a, sp.x, sp.y);
  }

  function step(a, t, dt) {
    var tp = tempoOf(a.id);
    /* 걷기 — 목표를 향해 걸으되, 앞에 동료가 있으면 뒤로 밀지 않고 옆으로 비켜 스쳐 지나간다 */
    if (a.walking) {
      var dx = a.tx - a.x, dy = a.ty - a.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var sp = tp.speed * dt;
      if (dist <= sp || dist < 1.2) {
        a.x = a.tx; a.y = a.ty;
        if (a.path && a.path.length > 1) {
          /* 돌아가는 길목에 먼저 닿았다 — 다음 목적지로 */
          a.path.shift();
          a.tx = a.path[0].x; a.ty = a.path[0].y;
          a.progT = 0; a.progX = a.x; a.progY = a.y; a.jamT = 0;
        } else {
          a.path = null;
          a.walking = false;
          a.jamT = 0; a.sideN = 0;
          if (a.wantSeat) { seatNow(a); }
          /* 걸음을 마치면 제자리에서 숨을 고른다 — 정승마다 쉬는 길이가 다르다 */
          a.next = t + (tp.stopMin + Math.random() * tp.stopVar) * 1000;
          /* 창가에 다다르면 바깥(오른쪽)을 바라보며 조금 더 머문다 */
          if (a.toWindow) {
            a.toWindow = false;
            a.face = 1;
            a.next = t + 2400 + Math.random() * 1600;
          }
        }
      } else {
        var ux = dx / dist, uy = dy / dist;
        var dir = steerDir(a, ux, uy);
        /* 아주 가까이 마주치면 한 사람이 잠깐 걸음을 늦춰 길을 비켜 준다 — 서로 밀어붙이지 않게 */
        var give = yieldTo(a, ux, uy);
        a.x += dir.x * sp * give;
        a.y += dir.y * sp * give;
        if (dir.x < -0.12) a.face = -1;
        else if (dir.x > 0.12) a.face = 1;
      }
    }

    /* 진행 감시 — 2초 남짓 나아가지 못하면 옆으로 비켜 보고, 그래도 막히면 목적지를 새로 고른다.
       (예전에는 끼인 신하가 목적지에 닿지 못해 walking 이 풀리지 않고 제자리걸음만 했다) */
    if (a.walking) {
      if (a.progT == null) { a.progT = 0; a.progX = a.x; a.progY = a.y; a.jamT = 0; a.sideN = 0; }
      a.progT += dt;
      if (a.progT >= 0.4) {
        var gain = Math.abs(a.x - a.progX) + Math.abs(a.y - a.progY) * 0.9;
        a.progX = a.x; a.progY = a.y;
        var rate = gain / a.progT;
        a.progT = 0;
        /* 걸음 속도(70~100)에 한참 못 미치면 막힌 것으로 본다 */
        if (rate < 18) a.jamT += 0.4;
        else a.jamT = Math.max(0, a.jamT - 0.4);
      }
      if (a.jamT >= 0.5 && a.sideN === 0) {
        if (sidestep(a)) { a.sideN = 1; a.jamT = 0.15; a.progT = 0; }
        else a.jamT = 1.5;
      } else if (a.jamT >= 0.9 && a.sideN === 1) {
        if (sidestep(a)) { a.sideN = 2; a.jamT = 0.15; a.progT = 0; }
        else a.jamT = 1.5;
      }
      if (a.jamT >= 1.5) {
        a.jamT = 0; a.sideN = 0;
        /* 전하·어좌로 가는 길은 임의로 바꾸지 않는다 — 잠시 뒤 다시 걸으면 된다 */
        if (a.id === 'master' || a.wantSeat) { a.next = t + 500; }
        else {
          a.path = null;
          a.jamN = (a.jamN || 0) + 1;
          /* 끼인 자리를 떠나 다른 빈 자리로 — 가까운 곳부터 고른다 */
          if (!wanderOn(a)) { a.walking = false; a.next = t + 400 + Math.random() * 500; }
        }
      }
    } else {
      a.jamT = 0; a.sideN = 0;
    }

    /* 몸이 맞부딪혔을 때의 정리 — 다섯 명 전부를 한 번에 보고 조금씩만 나눈다.
       (예전에는 한 사람씩 축마다 화면 픽셀 96px 로 밀어, 폰에서는 마루보다 큰 힘이 되어 진동했다) */
    if (!a.seated) {
      var locked = clampFloor(a.x, a.y);
      a.x = locked.x; a.y = locked.y;
    }

    /* 점프 */
    if (a.jumpT > 0) {
      a.jumpT += dt;
      if (a.jumpT >= a.jumpDur) {
        a.jumpT = 0; a.jumpY = 0;
        a.el.classList.add('landing');
        setTimeout(function () { a.el.classList.remove('landing'); }, 220);
      } else {
        a.jumpY = Math.sin(Math.PI * (a.jumpT / a.jumpDur)) * (a.h || 90) * 0.62;
      }
    }

    /* 말풍선 만료 */
    if (a.bubUntil && t > a.bubUntil) {
      a.bubble.classList.remove('show');
      a.bubUntil = 0;
      setTimeout(function () {
        if (!a.bubUntil && a.bubble) a.bubble.textContent = '';
      }, 220);
    }

    /* 마루에 내려온 전하는 잠시 뒤 복위 */
    if (a.id === 'master' && !a.seated && !a.walking && a.returnAt && t > a.returnAt) {
      a.returnAt = 0;
      a.wantSeat = true;
      goTo(a, STAND_SPOT.x, STAND_SPOT.y);
    }

    /* 자율 행동 — 움직임 줄이기(prefers-reduced-motion) 설정이어도 걷기·배회는 계속한다 */
    if (!a.walking && a.jumpT === 0 && !a.bowUntil && t > a.next) {
      if (a.id === 'master') {
        var rm = Math.random();
        if (rm < 0.5) {
          say(a, pick(LINES.master), 2300);
          a.next = t + 8000 + Math.random() * 7000;
        } else if (rm < 0.72) {
          command(null, null, 2400, true);
          a.next = t + 14000 + Math.random() * 9000;
        } else {
          a.next = t + 6000 + Math.random() * 6000;
        }
      } else {
        var r = Math.random();
        if (a.status === 'working') {
          /* 집무 중에는 마루를 돌아다니지 않고 서서 문서를 읽는다 */
          if (r < 0.5) say(a, pick(LINES.working), 2400);
          else if (r < 0.7) a.face = SEAT_HEAD.x < a.x ? -1 : 1;
          a.next = t + 5600 + Math.random() * 5200;
        } else if (r < 0.82) {
          /* 배회가 늘 먼저 — 걸음이 실제로 시작되지 않았으면 0.8초 뒤 다시 시도한다 */
          var moved = wanderOn(a);
          a.next = moved ? t + 60000 : t + 800;
        } else if (r < 0.88) {
          startJump(a);
          a.next = t + 1500 + Math.random() * 1600;
        } else if (r < 0.93) {
          var mate = nearMate(a);
          if (mate) { chatPair(a, mate); a.next = t + 3600 + Math.random() * 2600; }
          else { a.face = Math.random() < 0.5 ? -1 : 1; a.next = t + 1800 + Math.random() * 1800; }
        } else if (r < 0.97) {
          /* 멈춰 서서 어좌 쪽을 바라보거나 두리번거린다 */
          a.face = (Math.random() < 0.62) ? (SEAT_HEAD.x < a.x ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1);
          a.next = t + 2400 + Math.random() * 2800;
        } else {
          if (a.status === 'working') say(a, pick(LINES.working), 2400);
          else say(a, pick(LINES.idle), 2400);
          a.next = t + 4200 + Math.random() * 3400;
        }
      }
    }

    /* ---- 걷기·집무·부복 프레임: 팔과 다리가 실제로 번갈아 움직이게 ---- */
    if (a.bowUntil && t >= a.bowUntil) { a.bowUntil = 0; a.next = t + 800 + Math.random() * 900; }
    var bowing = !!a.bowUntil;
    var mode = a.seated ? 'seat' : (bowing ? 'bow' : (a.walking ? 'walk' : ((a.status === 'working' && a.jumpT === 0) ? 'work' : 'idle')));
    if (mode !== a.mode) { a.mode = mode; a.frameT = 0; }
    a.frameT += dt * 1000;
    var want = 'b';
    if (mode === 'walk') {
      var seq = walkSeq(a.id);
      var fms = tempoOf(a.id).frameMs;
      want = seq[(Math.floor(a.frameT / fms) + (FRAME_PHASE[a.id] || 0)) % seq.length];
    } else if (mode === 'bow') {
      /* 절 전용 그림이 있으면 그 그림으로, 없으면 정자세(b)에 CSS 숙임을 얹는다 */
      want = hasBow(a.id) ? 'bow' : 'b';
    } else if (mode === 'work') {
      /* 두루마리를 펼쳐 읽다가 잠깐 고개를 든다 */
      var cyc = ['read', 'read', 'read', 'b'];
      want = cyc[Math.floor(a.frameT / 440) % 4];
    }
    a.frame = want;
  }

  /* 이름표를 인물 위 별도 레이어에 앉힌다 — 삼정승은 발밑에, 전하는 관 바로 위에 */
  function placeTag(a) {
    var t = a.tagEl;
    if (!t) return;
    if (!a._tagW) {
      a._tagW = t.offsetWidth || 64;
      a._tagH = t.offsetHeight || 19;
    }
    var f = fit();
    var gap = Math.max(10, Math.min(18, Math.round(16 * f.sc)));
    var cx, top;
    if (a.seated) {
      var hp = artPoint(SEAT_HEAD.x, SEAT_HEAD.y);
      cx = hp.x;
      top = hp.y - gap - a._tagH;
    } else {
      var fp = artPoint(a.x, a.y);
      cx = fp.x;
      if (a.id === 'master') top = fp.y - (a.h || 100) - gap - a._tagH;
      else top = fp.y + 9;                       /* 발밑 그림자 바로 아래 */
      /* 무대 아래로 이름표가 내려가지 않도록 마지막으로 한 번 더 막는다 */
      if (W && H) top = Math.min(top, H - a._tagH - 4);
    }
    var half = a._tagW / 2;
    cx = clamp(cx, half + 4, Math.max(half + 4, W - half - 4));
    t.style.transform = 'translate3d(' + (cx - half).toFixed(1) + 'px,' + top.toFixed(1) + 'px,0)';
    t.style.zIndex = String(a.seated ? 96 : (100 + Math.round(depthOf(a.y) * 200)));
  }

  function draw(a) {
    var el = a.el;
    if (a.seated) {
      /* 어좌에 앉은 전하는 배경 그림(room-seated) 속에 있으니 이름표·말풍선만 머리 위에 얹는다 */
      var hp = artPoint(SEAT_HEAD.x, SEAT_HEAD.y);
      var hh = 2, ww = 26;
      a.h = hh; a.w = ww;
      a._cx = hp.x;
      /* 이름표는 익선관 바로 위에 붙인다 — 화면 크기와 무관하게 그림 기준 13 눈금 위 */
      var fseat = fit();
      el.style.setProperty('--seat-gap', Math.max(9, Math.round(16 * fseat.sc)) + 'px');
      if (a._h !== 'seat') {
        el.style.width = ww + 'px';
        el.style.height = hh + 'px';
        a._h = 'seat';
      }
      el.style.transform = 'translate3d(' + (hp.x - ww / 2).toFixed(1) + 'px,' + (hp.y - hh).toFixed(1) + 'px,0)';
      el.style.zIndex = '96';
      a.body.style.transform = 'none';
      a.shadow.style.opacity = '0';
    } else {
      var depth = depthOf(a.y);                 // 0 = 뒤(어좌) · 1 = 앞
      var s = DEPTH_MIN + (DEPTH_MAX - DEPTH_MIN) * depth;
      var base = baseHeight();
      var hh = Math.max(26, base * s);
      /* 그림 칸은 넓게 잡고 img 는 object-fit:contain — 두루마리를 펼친 넓은 스프라이트(대제학)도
         높이를 줄이지 않고 다른 신하와 같은 키로 서게 한다. */
      var ww = hh * 0.88;
      var fp = artPoint(a.x, a.y);
      var px = fp.x;
      var py = fp.y;
      a.h = hh; a.w = ww;
      a._cx = px;
      var tw = tempoOf(a.id).frameMs * 4;
      if (a._wt !== tw) { a._wt = tw; el.style.setProperty('--walk-t', tw + 'ms'); }
      if (a._h !== 'walk' || !a._hh || Math.abs(a._hh - hh) > 0.4) {
        el.style.width = ww.toFixed(1) + 'px';
        el.style.height = hh.toFixed(1) + 'px';
        a._h = 'walk';
        a._hh = hh;
      }
      el.style.transform = 'translate3d(' + (px - ww / 2).toFixed(1) + 'px,' + (py - hh).toFixed(1) + 'px,0)';
      el.style.zIndex = String(100 + Math.round(depth * 200) + (a.walking ? 0 : 0));
      a.body.style.transform = 'translateY(' + (-a.jumpY).toFixed(1) + 'px)';
      var k = Math.max(0.34, 1 - a.jumpY / (hh * 1.5));
      a.shadow.style.transform = 'translate(-50%,50%) scale(' + k.toFixed(3) + ')';
      a.shadow.style.opacity = (0.72 * Math.max(0.3, 1 - a.jumpY / (hh * 1.8))).toFixed(3);
    }

    /* 스프라이트는 왼쪽 3/4 각도로 그려져 있다 — face=1(오른쪽)일 때 좌우를 뒤집는다 */
    if (a._face !== a.face) { a._face = a.face; el.style.setProperty('--face', -a.face); }
    /* 말풍선이 무대 밖으로 잘리지 않게 안쪽으로 당긴다 */
    if (a.bubUntil && a.bubble && W) {
      var bw = a.bubble.offsetWidth;
      if (bw) {
        var cx = a._cx || 0;
        var bl = cx - bw / 2;
        var want = clamp(bl, 4, Math.max(4, W - bw - 4));
        a.bubble.style.setProperty('--bx', (want - bl).toFixed(1) + 'px');
      }
    }
    if (a._walk !== a.walking) { el.classList.toggle('walking', a.walking); a._walk = a.walking; }
    if (a._fr !== a.frame) {
      a._fr = a.frame;
      var fEls = el.querySelectorAll('.fig img');
      for (var fi = 0; fi < fEls.length; fi++) {
        fEls[fi].classList.toggle('on', fEls[fi].getAttribute('data-fr') === a.frame);
      }
    }
    if (a._seated !== a.seated) {
      el.classList.toggle('seated', a.seated);
      a._seated = a.seated;
      var lab = a.name + ' · ' + (a.seated ? '어좌에 앉음' : statusLabel(a.status));
      el.setAttribute('aria-label', lab);
      el.title = lab;
    }
    placeTag(a);
    var working = a.status === 'working' && !a.seated;
    if (a._work !== working) { el.classList.toggle('working', working); a._work = working; }
    if (a._status !== a.status) {
      a._status = a.status;
      if (a.dot) a.dot.className = 'dot ' + (a.status || 'idle');
    }
    var idle = !a.walking && !working;
    if (a._idle !== idle) { el.classList.toggle('idle', idle); a._idle = idle; }
    var talking = !a.walking && !a.seated && !!a.bubUntil;
    if (a._talk !== talking) { el.classList.toggle('talking', talking); a._talk = talking; }
    if (a.id === 'master' && !a._master) { el.classList.add('master'); a._master = true; }
  }

  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (!W || !H) measure();
    var dt = lastT ? Math.min(0.05, Math.max(0, (t - lastT) / 1000)) : 0.016;
    lastT = t;
    var ids = [];
    for (var id in actors) ids.push(id);
    for (var i = 0; i < ids.length; i++) step(actors[ids[i]], t, dt);
    /* 다섯이 서로 비키는 힘은 한 번에 계산해 조금씩만 나눈다 */
    resolveCrowd(dt);
    for (i = 0; i < ids.length; i++) draw(actors[ids[i]]);
    setSeatBg(actors.master && actors.master.seated);
  }

  return {
    boot: boot,
    measure: measure,
    sync: sync,
    applyGeom: applyGeom,
    kingGoTo: kingGoTo,
    react: react,
    say: say,
    sayTo: function (id, text, ms, multi) { say(actors[id], text, ms, true, multi); },
    command: command,
    order: order,
    done: done,
    toThrone: toThrone,
    /* 검증용 — 인물의 발·이름표가 무대 안에 있는지 잰다 */
    audit: function () {
      var pr = root ? root.getBoundingClientRect() : { top: 0, bottom: 0, height: 0 };
      var out = { w: Math.round(W), h: Math.round(H), stageH: Math.round(pr.height), actors: [] };
      for (var id in actors) {
        var a = actors[id];
        var r = a.el.getBoundingClientRect();
        var tr = a.tagEl ? a.tagEl.getBoundingClientRect() : { top: 0, bottom: 0 };
        out.actors.push({
          id: id, seated: !!a.seated, walking: !!a.walking, mode: a.mode, frame: a.frame,
          x: Math.round(a.x), y: Math.round(a.y), tx: Math.round(a.tx), ty: Math.round(a.ty),
          jam: Math.round((a.jamT || 0) * 10) / 10, side: a.sideN || 0, retargets: a.jamN || 0,
          feetY: Math.round(r.bottom - pr.top), tagTop: Math.round(tr.top - pr.top), tagBottom: Math.round(tr.bottom - pr.top),
          clipped: tr.bottom > pr.bottom + 0.5
        });
      }
      return out;
    }
  };
})();

/* ------------------------------ 화면 ------------------------------ */

const App = (function () {
  let state = { chat: {}, board: {}, memos: {}, meetings: {}, pickles: {}, tokens: {}, groupChat: {}, groupChatRoles: {}, morningBrief: {} };
  let mode = 'local';
  let active = loadActive();
  let aiBusy = {};
  let chatPinned = true;

  /* --- 전하 Google 로그인 (2026-12-29 Firebase 보안 잠금 — B안) ---
     office 데이터(대화·회의·보드·단톡방·아침 조사)는 비로그인으로도 그대로 실시간 동기화되고,
     AI 열쇠 노드(office/aiConfig)만 전하 소유자 계정(suths778@gmail.com) 전용으로 잠겨 있다.
     로그인(ID 토큰)은 그 열쇠를 읽고 쓸 때만 붙는다. */
  let authState = 'checking';
  let authTok = '';
  let authBound = false;
  let authHidden = false;
  let unauthAt = 0;

  /* --- 💬 단톡방 상태 --- */
  let gcChannel = loadGcChannel();
  let gcTargets = loadGcTargets();     /* { gemini:false } 처럼 명시로 끈 자리만 false, 없는 칸은 참여 */
  let gcBusy = false;                  /* 전하 한 줄에 신하들이 차례대로 답하는 중 */
  let gcAbort = false;
  let gcTypingSeat = '';               /* '입력 중...' 을 띄울 신하 */
  let gcAbortCtl = null;
  let gcWake = null;                   /* 간격 기다리기를 중단 때 곧 깨운다 */
  let gcPinned = true;
  let gcLastSync = '';
  /* --- gc3: 의견 조율 · 아침 조사 · 업무분장 --- */
  let gcDebating = false;              /* 🔥 조율→1안 3라운드 진행 중 */
  let gcDebateStep = '';               /* 진행 배지에 띄울 글 (예: 1R 각자 의견 · 우의정 제미나이) */
  let gcTypingLbl = '';                /* '입력 중...' 대신 띄울 라벨 */
  let gcPasteOpen = false;             /* 오늘 조사 직접 붙여넣기 칸 펼침 */
  let gcManualBrief = loadGcManualBrief();
  let gcRolesEditDirty = {};

  function boot() {
    migrateAI();
    Stage.boot();
    bindGlobal();
    bindPanel();
    bindSettings();
    /* 예전에 화풍 전환 버튼이 남긴 저장값은 지운다 — 이제 극장판 애니 한 화풍뿐이다 */
    try { localStorage.removeItem('josen.theme.v1'); } catch (e) { /* 무시 */ }

    const saved = loadCfg();
    Store.subscribe(function (s, m) { state = s; mode = m; render(); });
    /* 합류를 기다리다 멈춘 회의를 이어받는다 — 화면을 닫았다 다시 열어도 회의가 죽지 않게 */
    meetResumeWatch();
    window.addEventListener('pagehide', function () {
      const id = curMeetId;
      const mm = id && state.meetings[id];
      if (mm && mm.waitingRound) Store.setMeeting(id, { driver: null, driverTs: 0 });
      try { Store.suspend(); } catch (e) { /* 무시 */ }
    });
    /* 뒤로가기로 bfcache 에서 되살아난 경우 — pagehide 에서 닫아 둔 스트림을 다시 연다 */
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      if (!saved || isDefaultDb(saved.url)) {
        Store.connectAuth(DEFAULT_DB_URL, '').then(afterRemoteConnect);
      }
    });
    bindAuthGate();
    if (saved && saved.url && !isDefaultDb(saved.url)) {
      /* 다른 DB 주소를 직접 넣은 기기 — 예전처럼 그 주소에 그대로 붙는다 */
      Store.connect(saved).then(afterRemoteConnect).catch(function () {
        Store.useLocal();
        toast('실시간 DB에 닿지 못했습니다. 한지 모드로 시작합니다.');
      });
    } else if (saved && !saved.url) {
      /* 전하가 '한지 모드로'를 골라 둔 기기 — 이 브라우저 저장만 쓴다 */
      authHidden = true;
      authState = 'signedout';
      Store.useLocal();
      updateAuthUi();
    } else {
      /* 기본 실시간 DB — 비로그인으로도 office 데이터는 그대로 실시간 연결(B안) */
      Store.useLocal();
      connectPublic().then(function () { Auth.init(); });
    }
    clock();
    setInterval(clock, 15000);
    window.addEventListener('office-error', function (e) { toast(e.detail); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSettings(); closeInstallGuide(); }
    });
  }

  /* --- 전하 Google 로그인 · 실시간 연결 (2026-12-29 Firebase 보안 잠금 — B안) --- */
  function afterRemoteConnect() {
    /* 실시간 DB에 붙었으면 정승·대제학의 열쇠를 비공개 노드(office/aiConfig)에서 자동으로 가져온다(로그인했을 때만) */
    pullAiKeysFromRemote();
    /* 신하별 업무분장이 아직 DB에 없으면 기본값을 한 번 올려 둔다 */
    ensureGcRoles();
  }

  function isDefaultDb(u) {
    return String(u || '').trim().replace(/\/+$/, '') === DEFAULT_DB_URL;
  }

  /* 기본 DB에 비로그인으로 붙는다 — office 데이터는 모두 열려 있다(B안 규칙) */
  async function connectPublic() {
    try {
      await Store.connectAuth(DEFAULT_DB_URL, '');
      afterRemoteConnect();
    } catch (e) {
      Store.useLocal();
      toast('실시간 DB에 닿지 못했습니다. 한지 모드로 시작합니다.');
    }
  }

  function updateAuthUi() {
    const btn = $('#authLock');
    if (btn) {
      btn.hidden = !!authHidden;
      if (authState === 'signedin') {
        btn.textContent = '🔒';
        btn.title = '전하 Google 로그인됨 — 누르면 로그아웃';
        btn.classList.add('on');
      } else {
        btn.textContent = '🔐 로그인';
        btn.title = '전하의 Google 계정으로 로그인 (AI 열쇠 자동 연결)';
        btn.classList.remove('on');
      }
    }
    const st = $('#authStatus');
    if (st) {
      if (authState === 'signedin') {
        const u = Auth.user();
        st.textContent = '전하 계정(' + ((u && u.email) || OWNER_EMAIL) + ')으로 로그인되어 있옵니다 — AI 열쇠가 자동 연결됩니다.';
        st.className = 'status ok';
      } else if (authState === 'checking') {
        st.textContent = '로그인 상태를 확인하는 중이옵니다…';
        st.className = 'status info';
      } else if (authState === 'denied' || authState === 'error') {
        st.textContent = Auth.message() || '로그인하지 못했소이다.';
        st.className = 'status err';
      } else {
        st.textContent = '로그인하지 않았소이다 — 전하의 Google 계정으로 로그인하면 AI 열쇠를 기기끼리 자동으로 맞춥니다. (지금도 대화·회의는 그대로 실시간 동작하오)';
        st.className = 'status info';
      }
    }
  }

  function bindAuthGate() {
    if (authBound) return;
    authBound = true;

    const lockBtn = $('#authLock');
    if (lockBtn) lockBtn.addEventListener('click', function () {
      if (Auth.signedIn()) {
        if (!window.confirm('전하의 Google 로그인을 풀겠습니까? (다시 들어오려면 한 번 더 로그인하면 되옵니다)')) return;
        Auth.signOut();
      } else {
        Auth.signIn();
      }
    });
    const sLogin = $('#authLoginBtn');
    if (sLogin) sLogin.addEventListener('click', function () { Auth.signIn(); });
    const sLogout = $('#authLogoutBtn');
    if (sLogout) sLogout.addEventListener('click', function () { Auth.signOut(); });

    /* 토큰이 만료돼 private 노드(office/aiConfig)가 401 을 내면 한 번 새 토큰으로 다시 시도한다 */
    window.addEventListener('office-unauth', function (e) {
      const now = Date.now();
      if (now - unauthAt < 15000) return;
      unauthAt = now;
      if (Number(e.detail) === 401 && Auth.signedIn()) Auth.refresh(true);
    });

    Auth.subscribe(function (st, u) {
      authState = st;
      updateAuthUi();
      const tok = Auth.getToken();
      if (st === 'signedin') {
        try { window.__AI_SYNC__ = { phase: 'signedin-cb', tokLen: (tok || '').length, same: tok === authTok, mode: Store.mode(), at: Date.now() }; } catch (e) { /* 무시 */ }
        if (tok && tok !== authTok) {
          authTok = tok;
          /* 로그인했으면 AI 열쇠를 비공개 노드에서 자동으로 당겨온다 (키 칸이 빈 기기만 채워진다) */
          if (Store.mode() === 'fb') pullAiKeysFromRemote();
        }
      } else if (st === 'signedout' || st === 'denied') {
        authTok = '';
        if (st === 'denied') toast(Auth.message());
      } else if (st === 'error') {
        toast(Auth.message());
      }
    });
  }

  /* --- 설정 저장값 --- */
  function loadCfg() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      /* 한 번도 설정한 적 없는 기기: 기본 Firebase 주소로 바로 실시간 모드 */
      if (raw == null) return { url: DEFAULT_DB_URL, auth: '' };
      const c = JSON.parse(raw);
      if (!c || typeof c !== 'object') return null;
      return c;
    } catch (e) { return null; }
  }

  /* --- 시계 --- */
  function clock() {
    const d = new Date();
    const hh = ('0' + d.getHours()).slice(-2);
    const mm = ('0' + d.getMinutes()).slice(-2);
    const box = $('#clock');
    if (box) box.textContent = hh + ':' + mm + ' 경';
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    const t = $('#today');
    if (t) t.textContent = d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + days[d.getDay()] + ')';
  }

  /* --- 토스트 --- */
  let toastTimer = null;
  function toast(msg) {
    const box = $('#toast');
    if (!box) return;
    box.textContent = msg;
    box.hidden = false;
    box.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      box.classList.remove('show');
      setTimeout(function () { box.hidden = true; }, 240);
    }, 3000);
  }

  /* --- 공통 렌더 --- */
  function pickles() {
    return PICKLE_DEFAULTS.map(function (d) {
      const cur = state.pickles[d.id];
      if (!cur) return d;
      /* 다른 곳에서 PATCH 로 넣은 명부에 id 가 빠져 있으면(예: 도승지 요) 기본 자리 id 를 채운다 —
         무대 스프라이트가 undefined.png 를 찾던 404 방지 */
      return cur.id ? cur : Object.assign({}, cur, { id: d.id });
    });
  }
  /* 명부·보드에 남은 옛 게스트(재이·시운)의 이름도 읽힌다 */
  function pickleInfo(id) {
    return state.pickles[id] || RETIRED_INFO[id] || { name: id || '미정', mark: '·', color: '#6b5a45' };
  }
  function peopleIn(roomId) {
    return pickles().filter(function (p) { return (p.home || 'hall') === roomId; });
  }
  function chatList() {
    return Object.keys(state.chat).map(function (k) { return state.chat[k]; })
      .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
  }
  function boardList() {
    return Object.keys(state.board).map(function (k) { return Object.assign({ id: k }, state.board[k] || {}); })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }
  /* 옛 기록(AI 가 남긴 사주 상소문 등)은 text 대신 title·body 로 저장되어 있다 */
  function memoBody(m) { return String(m.text || m.body || '').trim(); }
  function memoList() {
    return Object.keys(state.memos).map(function (k) { return Object.assign({ id: k }, state.memos[k] || {}); })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }

  function render() {
    renderStage();
    renderTabs();
    renderPanelHead();
    const body = $('#panelBody');
    if (body && !body.firstChild) body.innerHTML = template(active);
    renderBadge();
    renderPanelData();
  }
  function renderBadge() {
    const b = $('#modeBadge');
    if (!b) return;
    if (mode === 'fb') {
      b.textContent = '실시간 연결';
      b.className = 'mode-badge live';
    } else {
      b.textContent = '한지 모드 · 로컬';
      b.className = 'mode-badge local';
    }
  }

  /* --- 어전 무대 · 탭 --- */
  function clipText(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  function doingOf(ownerId) {
    return boardList().filter(function (b) {
      return b.owner === ownerId && b.status === 'doing';
    }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }
  function taskText(ownerId) {
    const list = doingOf(ownerId);
    if (!list.length) return '⚙️ 집무 중…';
    return '⚙️ ' + clipText(list[0].title, 14) + ' 진행 중' + (list.length > 1 ? ' +' + (list.length - 1) : '');
  }

  function renderStage() {
    const list = [{
      id: 'master',
      name: '현수 전하',
      status: active === 'throne' ? 'working' : 'idle',
      room: active === 'throne' ? 'throne' : 'hall',
      sig: spriteSrc('master'),
      img: spriteSrc('master')
    }];
    pickles().forEach(function (p) {
      const def = PICKLE_DEFAULT_MAP[p.id] || {};
      list.push({
        id: p.id,
        name: p.name,
        status: p.status || 'idle',
        room: ROOM_MAP[p.home] ? p.home : 'hall',
        sig: spriteSrc(p.id),
        img: spriteSrc(p.id),
        task: p.status === 'working' ? taskText(p.id) : ''
      });
    });
    Stage.sync(list);
    renderSummary();
    watchBoardDone();
    linkWorking();
  }

  /* --- 어전 하단 1줄 현황 --- */
  function renderSummary() {
    const box = $('#summaryText');
    if (!box) return;
    const doing = boardList().filter(function (b) { return b.status === 'doing'; }).length;
    const done = boardList().filter(function (b) { return b.status === 'done'; }).length;
    box.textContent = '진행 중 ' + doing + '건 · 완료 ' + done + '건';
  }

  /* 진행(doing)인 작업이 있으면 담당 신하는 집무 중으로 */
  let linking = false;
  function linkWorking() {
    if (linking) return;
    linking = true;
    try {
      pickles().forEach(function (p) {
        const cur = state.pickles[p.id];
        if (!cur || cur.status === 'working') return;
        if (doingOf(p.id).length) Store.setPickle(p.id, { status: 'working' });
      });
    } finally { linking = false; }
  }

  /* 작업이 done으로 바뀌는 순간을 잡아 완료 연출 */
  let boardSeen = null;
  function watchBoardDone() {
    const now = {};
    boardList().forEach(function (b) { now[b.id] = b.status; });
    if (boardSeen) {
      boardList().forEach(function (b) {
        if (b.status === 'done' && boardSeen[b.id] && boardSeen[b.id] !== 'done') celebrate(b);
      });
    }
    boardSeen = now;
  }
  function celebrate(b) {
    Stage.done(b.owner, b.title);
    toast('아뢰오!! ' + clipText(b.title, 22) + ' 완료했사옵니다!');
  }

  /* 작업 상태 바꿈: 담당 신하의 집무 상태까지 함께 맞춘다 */
  function changeBoardStatus(id, next) {
    const b = state.board[id];
    if (!b) return;
    Store.setBoard(id, { status: next });
    if (next === 'done' && b.owner) {
      const rest = doingOf(b.owner).filter(function (o) { return o.id !== id; });
      if (!rest.length && state.pickles[b.owner] && state.pickles[b.owner].status === 'working') {
        Store.setPickle(b.owner, { status: 'idle' });
      }
    }
  }

  function roomCount(id) {
    const boards = boardList();
    if (id === 'throne') return boards.filter(function (b) { return b.status === 'open'; }).length;
    if (id === 'jiphyeonjeon') return Object.keys(state.meetings).length;
    if (id === 'groupchat') return 0;
    return boards.filter(function (b) { return b.status !== 'done'; }).length;
  }

  function renderTabs() {
    const nav = $('#tabs');
    if (!nav) return;
    nav.innerHTML = ROOMS.map(function (r) {
      const n = roomCount(r.id);
      return '<button class="tab" type="button" role="tab" aria-selected="' + (active === r.id) + '" data-room="' + r.id + '">' +
        '<span class="hanja">' + r.hanja + '</span>' +
        '<span class="name">' + esc(r.short || r.name) + '</span>' +
        (n ? '<span class="n">' + n + '</span>' : '') +
        '</button>';
    }).join('');
    const mark = $('#stageRoom');
    if (mark) mark.textContent = ROOM_MAP.throne.sub;
  }

  function renderPanelHead() {
    const r = ROOM_MAP[active];
    const t = $('#panelTitle');
    const s = $('#panelSub');
    if (t) t.textContent = r.hanja + ' · ' + r.name;
    if (s) s.textContent = r.sub;
  }

  function renderPanelData() {
    if (active === 'throne') { renderDesk(); renderChat(); }
    if (active === 'jiphyeonjeon') renderMeeting();
    if (active === 'library') renderLibrary();
    if (active === 'groupchat') renderGroupChat();
  }

  /* --- 서식(템플릿) --- */
  function hallHint() {
    const g = hasKey('gemini'), c = hasKey('claude'), z = hasKey('muze');
    const on = [];
    if (g) on.push('@제미나이');
    if (c) on.push('@클로드');
    if (z) on.push('@대제학');
    if (!on.length) return 'AI 열쇠가 없습니다 — ⚙️ 설정 → AI 비서에 정승이나 대제학 Muze의 키를 넣으면 답합니다. ‘@’로 시작해도 됩니다.';
    return '⚑ AI 비서가 켜져 있으면 ' + (g ? '우의정 제미나이' : (c ? '좌의정 클로드' : '대제학 Muze')) +
      '가 답합니다. ' + on.join(' · ') + ' · @모두(회의) 로 부를 수 있습니다.';
  }
  function template(id) {
    if (id === 'throne') {
      const aiOn = aiToggleDefault();
      return '' +
        '<div class="desk">' +
        '<form class="composer" id="orderForm" autocomplete="off">' +
        '<input id="orderInput" type="text" maxlength="200" placeholder="예) 12월 고객 상담 카드 정리하여 올리라">' +
        '<button type="submit" class="btn btn-primary">어명 내리기</button>' +
        '</form>' +
        '<div id="orderReply"></div>' +
        '</div>' +
        '<div class="chat-wrap">' +
        '<div class="chat-list" id="chatList"></div>' +
        '<form class="composer" id="chatForm" autocomplete="off">' +
        '<input id="chatInput" type="text" maxlength="1000" placeholder="신하들에게 말씀을 올리시오… (@클로드 · @제미나이 · @대제학 · @모두)">' +
        '<button type="button" class="chip' + (aiOn ? ' on' : '') + '" id="aiToggle" aria-pressed="' + (aiOn ? 'true' : 'false') + '">⚑ AI 비서</button>' +
        '<button type="submit" class="btn btn-primary">올리기</button>' +
        '</form>' +
        '<p class="hint" id="hallHint">' + hallHint() + '</p>' +
        '</div>';
    }
    if (id === 'jiphyeonjeon') {
      return '' +
        '<div class="jiph">' +
        '<form class="composer" id="meetForm" autocomplete="off">' +
        '<input id="meetInput" type="text" maxlength="300" placeholder="안건을 적으시오 — 예) 12월 고객 상담 카드 정리 자동화">' +
        '<button type="submit" class="btn btn-primary">🏛️ 회의 소집</button>' +
        '</form>' +
        '<p class="hint">우의정 제미나이(속도·실용) · 좌의정 클로드(전략·검토) · 대제학 Muze(문장·기획)가 <b>1라운드 입장 발표</b>로 시작해, 2라운드 상호 반론·보완 → 3라운드 재반박·절충 → 4라운드 실행 쟁점 → 5라운드 최종 합의까지 <b>서로 이름을 짚어 가며 다섯 라운드</b> 토론하고, 끝에 한 신하가 <b>📜 최종 통합 의견</b>을 정리합니다. <b>영의정 소신과 도승지 요</b>도 회의를 지켜보다 자기 자리에서 의견을 올려 함께 토론합니다. 중간에 [지금 결론 짓기]를 누르시면 그 자리에서 결론을 올리고, 한 말씀을 적어 보내시면 그 점을 파고들어 한 바퀴 더 토론합니다.</p>' +
        '<div id="meetNow"></div>' +
        '<h3 class="sec-title">근래의 회의록</h3>' +
        '<div class="meet-list" id="meetList"></div>' +
        '</div>';
    }
    if (id === 'groupchat') {
      return '' +
        '<div class="gc">' +
        '<div class="gc-top">' +
          '<div class="gc-channels" id="gcChannels" role="tablist" aria-label="단톡방 채널"></div>' +
          '<div class="gc-meta">' +
            '<span class="gc-save" id="gcSaveBadge">…</span>' +
            '<span class="gc-debate-status" id="gcDebateStatus" role="status" aria-live="polite" hidden></span>' +
            '<span class="gc-note">도승지 요 · 영의정 소신은 피클 비서라 자동으로 답하지 않소 — 📋 대화 요약 복사로 전해 주시오</span>' +
          '</div>' +
          '<div class="gc-tools">' +
            '<button type="button" class="gc-tool brief" data-gc="brief">🌅 오늘 조사 불러오기</button>' +
            '<button type="button" class="gc-tool" data-gc="copy">📋 대화 요약 복사</button>' +
            '<button type="button" class="gc-tool" data-gc="export">⬇ 내보내기(.txt)</button>' +
            '<button type="button" class="gc-tool danger" data-gc="clear">🗑 대화 비우기</button>' +
          '</div>' +
          '<div class="gc-paste" id="gcBriefPaste" hidden>' +
            '<p>오늘 조사(office/morningBrief.json)가 아직 없거나 오프라인이옵니다 — 오늘의 아침 조사 내용을 아래에 붙여넣고 <b>[적용]</b>을 누르시오.</p>' +
            '<textarea id="gcBriefPasteText" rows="4" placeholder="예) 날씨: 화곡 -2°C · 성수 -1°C … / 4채널: … / 오늘자 기사: …"></textarea>' +
            '<div class="gc-paste-row">' +
              '<button type="button" class="gc-paste-btn" data-gc="brief-apply">적용 — #아침-편집회의에 올리기</button>' +
              '<button type="button" class="gc-paste-btn ghost" data-gc="brief-cancel">닫기</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<details class="gc-roles" id="gcRoles">' +
          '<summary><span>📋 신하별 업무분장</span><span class="gc-roles-sub" id="gcRolesSub">다섯 자리 · 눌러서 편집</span></summary>' +
          '<div class="gc-roles-body" id="gcRolesBody"></div>' +
          '<div class="gc-roles-foot">' +
            '<button type="button" class="gc-roles-save" data-gc="roles-save">💾 업무분장 저장</button>' +
            '<span class="gc-roles-hint">저장하면 office/groupChatRoles.json 에 반영 (오프라인이면 이 브라우저에만)</span>' +
          '</div>' +
        '</details>' +
        '<div class="gc-list" id="gcList"></div>' +
        '<div class="gc-compose">' +
          '<div class="gc-targets" id="gcTargets" role="group" aria-label="답할 신하 고르기"></div>' +
          '<div class="gc-actions">' +
            '<button type="button" class="gc-debate" id="gcDebate" title="의견 조율 → 최종 1안: 1R 각자 의견 → 2R 동의·반대·보완 → 3R 최종 합의 1안">🔥 조율→1안</button>' +
            '<span class="gc-debate-hint">1R 각자 의견 → 2R 동의·반대·보완 → 3R 최종 합의 1안 (아침 조사 팩트 위에서만)</span>' +
            '<button type="button" class="gc-stop" id="gcStop" hidden>⏹ 중단</button>' +
          '</div>' +
          '<form class="gc-form" id="gcForm" autocomplete="off">' +
            '<textarea id="gcInput" rows="1" maxlength="1000" placeholder="메시지를 입력하시오…" title="Enter 전송 · Shift+Enter 줄바꿈" aria-label="단톡방 메시지 입력 (Enter 전송, Shift+Enter 줄바꿈)"></textarea>' +
            '<button type="submit" class="gc-send" id="gcSend">전송</button>' +
          '</form>' +
        '</div>' +
        '</div>';
    }
    return '' +
      '<div class="library">' +
      '<div class="roster-bar" id="rosterBar"></div>' +
      '<form class="composer" id="taskForm" autocomplete="off">' +
      '<input id="taskTitle" type="text" maxlength="200" placeholder="새 일감을 적으시오">' +
      '<select id="taskOwner" class="owner-select"></select>' +
      '<button type="submit" class="btn btn-primary">일감 올리기</button>' +
      '</form>' +
      '<h3 class="sec-title">일감 진행판</h3>' +
      '<div class="board-cols" id="boardCols"></div>' +
      '<h3 class="sec-title">상소문 보관함</h3>' +
      '<form class="composer" id="memoForm" autocomplete="off">' +
      '<input id="memoInput" type="text" maxlength="300" placeholder="상소문을 남기시오">' +
      '<button type="submit" class="btn">보관</button>' +
      '</form>' +
      '<ul class="memos" id="memoList"></ul>' +
      '</div>';
  }

  /* --- 대청마루 --- */
  /* 발신자 표시: 전하 · 영의정 소신 · 좌의정 클로드 · 우의정 제미나이를 회의록에서 분명히 가른다 */
  function whoOf(m) {
    if (m.who === 'master') return { name: '전하', mark: '殿', color: '#b78a1e' };
    if (m.who === 'claude') {
      const c = state.pickles.claude || {};
      return { name: AI_SEATS.claude.name, mark: '좌', color: c.color || '#6d28d9' };
    }
    if (m.who === 'gemini') {
      const g = state.pickles.gemini || {};
      return { name: AI_SEATS.gemini.name, mark: '우', color: g.color || '#2563eb' };
    }
    if (m.who === 'muze') {
      const z = state.pickles.muze || {};
      return { name: AI_SEATS.muze.name, mark: '뮤', color: z.color || '#0e7f6d' };
    }
    /* who 없이 저장된 옛 기록(다른 기기·AI 페이지가 쓴 글)도 표식 ㄱ·이름 소신이면 영의정으로 본다 */
    if (m.who === 'sosin' || (!m.who && (m.mark === 'ㄱ' || m.name === '소신'))) {
      const nm = (state.pickles.sosin && state.pickles.sosin.name) || '소신';
      return { name: /^영의정/.test(nm) ? nm : '영의정 ' + nm, mark: 'ㄱ', color: '#a3261d' };
    }
    const base = state.pickles[m.who] || RETIRED_INFO[m.who] || {};
    if (m.name || m.mark || m.color) {
      return { name: m.name || base.name || m.who, mark: m.mark || base.mark || '?', color: m.color || base.color || '#6b5a45' };
    }
    return { name: base.name || m.who, mark: base.mark || '?', color: base.color || '#6b5a45' };
  }

  function typingRow(seatId) {
    const s = AI_SEATS[seatId];
    if (!s) return '';
    return '<div class="msg"><span class="avatar" style="--c:' + esc(s.color) + '"><span class="mark">' + esc(s.mark) + '</span></span>' +
      '<div class="msg-body"><div class="msg-meta">' + esc(s.name) + ' · 생각 중</div>' +
      '<div class="bubble-msg typing"><i></i><i></i><i></i></div></div></div>';
  }

  function renderChat() {
    const list = $('#chatList');
    if (!list) return;
    const msgs = chatList();
    let html = '';
    if (!msgs.length) {
      html = '<p class="empty">아직 오간 말씀이 없습니다.<br>전하, 첫 말씀을 올려 보시오.</p>';
    } else {
      html = msgs.map(function (m) {
        const mine = m.who === 'master';
        const p = whoOf(m);
        return '' +
          '<div class="msg' + (mine ? ' me' : '') + '">' +
          '<span class="avatar" style="--c:' + esc(p.color) + '"><span class="mark">' + esc(p.mark) + '</span></span>' +
          '<div class="msg-body">' +
          '<div class="msg-meta">' + esc(p.name) + (m.ai ? '<span class="ai-tag">AI</span>' : '') + ' · ' + timeOf(m.ts) + '</div>' +
          '<div class="bubble-msg">' + esc(m.text) + '</div>' +
          '</div></div>';
      }).join('');
    }
    Object.keys(aiBusy).forEach(function (seat) { if (aiBusy[seat]) html += typingRow(seat); });
    list.innerHTML = html;
    if (chatPinned) list.scrollTop = list.scrollHeight;
  }

  function collectHistory() {
    const msgs = chatList().slice(-8);
    return msgs.map(function (m) {
      return { role: m.who === 'master' ? 'user' : 'assistant', content: m.text };
    });
  }

  /* ‘@호칭 본문’ 과 ‘@ 없는 호칭’ 을 모두 호칭과 본문으로 가른다
     — 호칭만 부른 경우에는 원문을 그대로 넘겨 빈 content 가 AI로 가지 않게 한다 */
  function parseChatInput(raw) {
    const s = String(raw || '').trim();
    if (!s) return { text: '', targets: null };
    if (s.charAt(0) !== '@') {
      const found = findPlainMention(s);
      if (!found) return { text: s, targets: null };
      const hit = AI_MENTIONS[found.word] || [found.seat];
      return { text: s, targets: hit.slice() };
    }
    const body = s.slice(1).trim();
    const m = body.match(/^([^\s,]+)\s*([\s\S]*)$/);
    if (!m) return { text: body || s, targets: null };
    const hit = AI_MENTIONS[m[1].replace(/[.,:;·!?]+$/, '').toLowerCase()];
    if (!hit) return { text: body || s, targets: null };
    const rest = m[2].replace(/^[\s,.:;·!?]+/, '').trim();
    return { text: rest || s, targets: hit.slice() };
  }

  function seatLabel(seat) { return AI_SEATS[seat] ? AI_SEATS[seat].name : seat; }

  async function sendChat(raw, aiOn) {
    const display = String(raw || '').trim();
    if (!display) return;
    const parsed = parseChatInput(display);
    Store.addChat({ who: 'master', text: display });

    let targets = parsed.targets;
    if (targets && targets.length === 1 && targets[0] === 'sosin') {
      toast('영의정 소신은 전하 곁에서 직접 아뢰옵니다 — AI 회신은 @제미나이 · @클로드 · @대제학 · @모두로 부르시오');
      renderChat();
      return;
    }
    /* 아직 초빙 전인 자리(도승지) — 자리는 있고 주인만 없다고 안내한다 */
    if (targets && targets.length === 1 && VACANT_PICKLES[targets[0]]) {
      toast(VACANT_PICKLES[targets[0]]);
      renderChat();
      return;
    }
    if (!targets) {
      if (!aiOn) { renderChat(); return; }
      const one = pickResponder();
      targets = one ? [one] : [];
    }
    if (!targets.length) {
      toast('AI 열쇠가 없습니다 — ⚙️ 설정 → AI 비서에 정승이나 대제학 Muze의 키를 넣으시오');
      renderChat();
      return;
    }

    const ready = targets.filter(hasKey);
    const missing = targets.filter(function (t) { return !hasKey(t); });
    if (missing.length) {
      toast(missing.map(function (t) { return seatLabel(t); }).join(' · ') + '의 열쇠가 없습니다 — ⚙️ 설정 → AI 비서');
    }
    if (!ready.length) { renderChat(); return; }

    ready.forEach(function (t) { aiBusy[t] = true; });
    renderChat();
    for (let i = 0; i < ready.length; i++) {
      const seat = ready[i];
      try {
        const reply = await callAI(collectHistory(), seat);
        const s = AI_SEATS[seat];
        Store.addChat({ who: seat, name: s.name, mark: s.mark, color: s.color, text: reply, ai: true });
      } catch (err) {
        toast(err && err.message ? err.message : (seatLabel(seat) + '의 응답을 받지 못했습니다'));
      }
      delete aiBusy[seat];
      renderChat();
    }
    aiBusy = {};
    renderChat();
  }

  /* ======================= 💬 단톡방 ======================= */
  function loadGcChannel() {
    try {
      const v = localStorage.getItem(GC_PREFIX + 'channel');
      if (v && GROUP_CHANNEL_MAP[v]) return v;
    } catch (e) { /* 무시 */ }
    return GROUP_CHANNELS[0].id;
  }
  function saveGcChannel() {
    try { localStorage.setItem(GC_PREFIX + 'channel', gcChannel); } catch (e) { /* 무시 */ }
  }
  function loadGcTargets() {
    try {
      const o = JSON.parse(localStorage.getItem(GC_PREFIX + 'targets') || 'null');
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }
  function saveGcTargets() {
    try { localStorage.setItem(GC_PREFIX + 'targets', JSON.stringify(gcTargets)); } catch (e) { /* 무시 */ }
  }
  function gcConnectedIds() {
    return GROUP_SEAT_ORDER.filter(function (id) { return hasKey(id); });
  }
  function gcSelectedIds() {
    return gcConnectedIds().filter(function (id) { return gcTargets[id] !== false; });
  }
  function gcMsgs(chId) {
    const box = (state.groupChat && state.groupChat[chId]) || {};
    return Object.keys(box).map(function (k) { return Object.assign({ id: k }, box[k] || {}); })
      .filter(function (m) { return m && typeof m.text === 'string' && m.text; })
      .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
  }
  function gcWho(m) {
    if (m.who === 'master') return { name: '전하', role: '', mark: '殿', color: '#b78a1e', master: true };
    if (m.who === 'note') return { name: GROUP_NOTE.name, role: '', mark: GROUP_NOTE.mark, color: GROUP_NOTE.color, note: true };
    if (m.who === 'brief') return { name: '오늘의 아침 조사', role: '영의정 소신 조사', mark: '🌅', color: '#1e3a5f' };
    if (m.who === 'consensus') return { name: '최종 합의 1안', role: '의견 조율 3R', mark: '결', color: '#a3261d' };
    const seat = GROUP_SEATS[m.who];
    if (seat) return { name: seat.name, role: seat.role, mark: seat.mark, color: seat.color };
    return { name: m.name || m.who || '신하', role: '', mark: m.mark || '·', color: m.color || '#6b5a45' };
  }
  /* 말풍선 안의 **굵게** 표시만 <b> 로 살려 준다 (먼저 esc 한 글자에만 적용 — 다른 태그는 만들지 않는다) */
  function gcFmt(text) {
    return esc(text).replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>');
  }
  function gcRowHtml(m) {
    if (m.kind === 'brief') return gcBriefCardHtml(m);
    if (m.kind === 'consensus') return gcConsensusCardHtml(m);
    const p = gcWho(m);
    if (p.master) {
      return '<div class="gc-row me">' +
        '<div class="gc-bubble-wrap">' +
          '<div class="gc-meta-line"><span class="gc-who me">' + esc(p.name) + '</span><span class="gc-time">' + timeOf(m.ts) + '</span></div>' +
          '<div class="gc-bubble me">' + esc(m.text) + '</div>' +
        '</div></div>';
    }
    return '<div class="gc-row' + (p.note ? ' note' : '') + '" style="--c:' + esc(p.color) + '">' +
      '<span class="gc-avatar" style="--c:' + esc(p.color) + '"><span>' + esc(p.mark) + '</span></span>' +
      '<div class="gc-bubble-wrap">' +
        '<div class="gc-meta-line">' +
          '<span class="gc-badge" style="--c:' + esc(p.color) + '">' + esc(p.name) + '</span>' +
          (p.role ? '<span class="gc-role">' + esc(p.role) + '</span>' : '') +
          '<span class="gc-time">' + timeOf(m.ts) + '</span>' +
        '</div>' +
        '<div class="gc-bubble">' + gcFmt(m.text) + '</div>' +
      '</div></div>';
  }
  function gcTypingHtml() {
    if (!gcTypingSeat) return '';
    const s = GROUP_SEATS[gcTypingSeat];
    if (!s) return '';
    return '<div class="gc-row" style="--c:' + esc(s.color) + '">' +
      '<span class="gc-avatar" style="--c:' + esc(s.color) + '"><span>' + esc(s.mark) + '</span></span>' +
      '<div class="gc-bubble-wrap">' +
        '<div class="gc-meta-line"><span class="gc-badge" style="--c:' + esc(s.color) + '">' + esc(s.name) + '</span>' +
        '<span class="gc-role">' + esc(s.role) + '</span><span class="gc-typing-lbl">' + esc(gcTypingLbl || '입력 중...') + '</span></div>' +
        '<div class="gc-bubble typing"><i></i><i></i><i></i></div>' +
      '</div></div>';
  }
  function renderGroupChat() {
    const list = $('#gcList');
    if (!list) return;
    if (!GROUP_CHANNEL_MAP[gcChannel]) gcChannel = GROUP_CHANNELS[0].id;
    const ch = GROUP_CHANNEL_MAP[gcChannel];

    /* 주제별 방 칩 */
    const chBox = $('#gcChannels');
    if (chBox) {
      chBox.innerHTML = GROUP_CHANNELS.map(function (c) {
        const n = gcMsgs(c.id).length;
        return '<button type="button" class="gc-ch' + (c.id === gcChannel ? ' on' : '') + '" role="tab" aria-selected="' + (c.id === gcChannel) +
          '" data-gc-ch="' + esc(c.id) + '">' + esc(c.name) +
          (n ? '<span class="gc-cnt">' + n + '</span>' : '') + '</button>';
      }).join('');
    }

    /* 저장 상태 배지 */
    const badge = $('#gcSaveBadge');
    const sync = Store.groupSync();
    if (badge) {
      badge.className = 'gc-save ' + sync;
      badge.textContent = sync === 'live' ? '● 실시간 저장 연결' : (sync === 'fail' ? '▲ 실시간 저장 끊김 · 이 브라우저에만 저장' : '● 이 브라우저에만 저장');
    }
    if (gcLastSync && gcLastSync !== sync && sync === 'fail') toast('실시간 저장에 닿지 못해 이 브라우저에만 저장하고 있사옵니다');
    gcLastSync = sync;

    /* 참여 대상 토글 칩 — 키 미연결 신하는 비활성 + 툴팁 "키 연결 시 참여" */
    const tBox = $('#gcTargets');
    if (tBox) {
      const conn = gcConnectedIds();
      const allOn = conn.length > 0 && conn.every(function (id) { return gcTargets[id] !== false; });
      let html = '<span class="gc-tlab">답할 신하</span>';
      html += '<button type="button" class="gc-tchip' + (allOn ? ' on' : '') + '" data-gc-t="all" aria-pressed="' + allOn + '"' +
        (conn.length ? '' : ' disabled') + '>전체</button>';
      GROUP_SEAT_ORDER.forEach(function (id) {
        const s = GROUP_SEATS[id];
        const on = hasKey(id);
        const pressed = on && gcTargets[id] !== false;
        const chip = '<button type="button" class="gc-tchip' + (pressed ? ' on' : '') + '" data-gc-t="' + id + '" aria-pressed="' + pressed + '"' +
          (on ? '' : ' disabled') + '>' + esc(s.short) + (on ? '' : ' 🔒') + '</button>';
        html += on ? chip : '<span class="gc-tchip-wrap" title="키 연결 시 참여">' + chip + '</span>';
      });
      tBox.innerHTML = html;
    }

    /* 신하별 업무분장 패널·붙여넣기 칸 */
    renderGcRoles();
    const pasteBox = $('#gcBriefPaste');
    if (pasteBox) pasteBox.hidden = !gcPasteOpen;

    /* 말풍선 + '입력 중...' — 조율 메시지 사이에는 라운드 구분선을 넣는다 */
    const msgs = gcMsgs(gcChannel);
    let html = '';
    if (!msgs.length) {
      const conn = gcConnectedIds();
      html = '<div class="gc-empty">' +
        '<b>' + esc(ch.name) + '</b> 방이 비어 있사옵니다.<br>' +
        (conn.length
          ? '메시지를 보내면 ' + conn.map(function (id) { return esc(GROUP_SEATS[id].name); }).join(' · ') + ' 이(가) 차례로 답하옵니다.'
          : 'AI 열쇠가 없사옵니다 — ⚙️ 설정 → AI 비서에 키를 넣으면 신하들이 답하옵니다.') +
        (gcChannel === 'morning'
          ? '<br><span class="gc-empty-note">먼저 <b>🌅 오늘 조사 불러오기</b>를 누르면 영의정 소신의 아침 조사가 이 방에 브리핑 카드로 올라오고, <b>🔥 조율→1안</b> 을 누르면 1R 각자 의견 → 2R 동의·반대·보완 → 3R 최종 합의 1안까지 자동으로 조율하옵니다.</span>'
          : '<br><span class="gc-empty-note">도승지 요 · 영의정 소신은 피클 비서라 자동으로 답하지 않소. 대화를 모아 [📋 대화 요약 복사]로 전해 주시오.</span>') +
        '</div>';
    } else {
      let prevRoundKey = '';
      msgs.forEach(function (m) {
        if (m.round && m.debateId) {
          const rk = m.debateId + ':' + m.round;
          if (rk !== prevRoundKey) { html += gcRoundDivHtml(m.round); prevRoundKey = rk; }
        } else if (m.who === 'master') {
          prevRoundKey = '';
        }
        html += gcRowHtml(m);
      });
    }
    html += gcTypingHtml();
    list.innerHTML = html;
    if (gcPinned) list.scrollTop = list.scrollHeight;

    /* 중단·전송·조율 단추 상태와 진행 배지 */
    const stop = $('#gcStop');
    if (stop) stop.hidden = !gcBusy;
    const send = $('#gcSend');
    if (send) send.disabled = gcBusy;
    const debateBtn = $('#gcDebate');
    if (debateBtn) debateBtn.disabled = gcBusy;
    const st = $('#gcDebateStatus');
    if (st) {
      st.hidden = !gcDebating;
      if (gcDebating) st.textContent = gcDebateStep || '🔥 의견 조율 중…';
    }
  }

  function gcAutoGrow() {
    const ta = $('#gcInput');
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight || 46, 120) + 'px';
  }
  function gcSleep(ms) {
    return new Promise(function (resolve) {
      let done = false;
      const fin = function () { if (done) return; done = true; if (gcWake === fin) gcWake = null; resolve(); };
      gcWake = fin;
      setTimeout(fin, ms);
    });
  }
  function stopGroupReply() {
    if (!gcBusy) return;
    gcAbort = true;
    if (gcAbortCtl) { try { gcAbortCtl.abort(); } catch (e) { /* 무시 */ } }
    if (gcWake) gcWake();
    toast(gcDebating ? '⏹ 의견 조율을 멈추었사옵니다' : '신하들의 답을 멈추었사옵니다');
  }

  /* 앞선 말풍선을 맥락으로 — Gemini·Claude 는 user/assistant 가 번갈아야 받으므로
     같은 역할이 이어지면 한 덩어리로 합치고, 맨 끝은 반드시 user(지금 차례 안내)로 끝낸다 */
  function gcHistory(chId, seatId) {
    const seat = GROUP_SEATS[seatId];
    const msgs = gcMsgs(chId).filter(function (m) { return m.who !== 'note'; }).slice(-14);
    const hist = [];
    msgs.forEach(function (m) {
      let role, content;
      if (m.who === 'master') { role = 'user'; content = '전하: ' + m.text; }
      else { role = 'assistant'; content = '[' + gcWho(m).name + '] ' + m.text; }
      const last = hist[hist.length - 1];
      if (last && last.role === role) last.content += '\n' + content;
      else hist.push({ role: role, content: content });
    });
    const turn = '[지금은 ' + seat.name + '의 차례이옵니다. 앞선 말풍선을 읽고 전하와 다른 신하들의 말에 이어서, 세 문장 이내로 짧고 분명하게 답하시오. 이름은 앞에 달지 마시오.]';
    if (!hist.length || hist[hist.length - 1].role !== 'user') hist.push({ role: 'user', content: turn });
    else hist[hist.length - 1].content += '\n\n' + turn;
    if (hist[0].role !== 'user') hist.unshift({ role: 'user', content: turn });
    return hist;
  }
  function gcSystem(ch, seatId) {
    const seat = GROUP_SEATS[seatId];
    const base = (AI_SEATS[seatId] && AI_SEATS[seatId].sys) || '';
    return base + '\n\n지금은 조선 궁궐 비서실 단톡방의 "' + ch.name + '" 방입니다. 방 주제: ' + ch.topic + '. ' +
      '전하와 다른 신하들이 한 방에서 말풍선으로 대화합니다. 앞선 말풍선 중 전하의 마지막 말에 ' + seat.name + '으로서 이어서 답하되, 다른 신하가 한 말은 필요하면 짧게 짚어 보충하시오. ' +
      '정중한 사극 어투("~하옵니다", "~소서")로 세 문장 이내, 200자 이내로 짧게. 목록 기호와 이모지는 꼭 필요할 때만. 자기 이름은 앞에 붙이지 마시오.';
  }

  async function sendGroupMsg(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    if (gcBusy) { toast('신하들이 답하는 중이옵니다 — ⏹ 중단을 누르거나 답이 끝나기를 기다리시오'); return; }
    const ch = GROUP_CHANNEL_MAP[gcChannel] || GROUP_CHANNELS[0];
    gcPinned = true;
    Store.addGroupMsg(ch.id, { who: 'master', text: text });
    renderGroupChat();

    const connected = gcConnectedIds();
    const selected = gcSelectedIds();
    if (!connected.length) { toast('AI 열쇠가 없사옵니다 — ⚙️ 설정 → AI 비서에 제미나이·Muze·클로드 열쇠를 넣으시오'); return; }
    if (!selected.length) { toast('답할 신하가 아무도 선택되지 않았사옵니다 — 입력칸 위 칩에서 고르시오'); return; }

    gcBusy = true; gcAbort = false;
    renderGroupChat();
    try {
      for (let i = 0; i < selected.length; i++) {
        if (gcAbort) break;
        const seatId = selected[i];
        const seat = GROUP_SEATS[seatId];
        gcShowTyping(seatId);
        /* 차례로 — 앞사람 말풍선이 맥락에 올라온 뒤 다음 이가 말하도록 약 1~2초 숨을 고른다 */
        if (i > 0) await gcSleep(1100 + Math.floor(Math.random() * 600));
        if (gcAbort) break;
        gcAbortCtl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        let reply = '';
        try {
          reply = await callAI(gcHistory(ch.id, seatId), seatId, {
            sys: gcSystem(ch, seatId),
            maxTokens: 420,
            signal: gcAbortCtl ? gcAbortCtl.signal : undefined
          });
        } catch (err) {
          if (gcAbort) break;
          const msg = (err && err.message) ? err.message : '응답을 받지 못했사옵니다';
          Store.addGroupMsg(ch.id, { who: 'note', text: '⚠️ ' + seat.name + '의 답을 얻지 못했사옵니다 — ' + msg });
          toast(seat.name + ': ' + msg);
        } finally {
          gcAbortCtl = null;
        }
        if (gcAbort) break;
        if (reply) {
          Store.addGroupMsg(ch.id, { who: seatId, name: seat.name, mark: seat.mark, color: seat.color, text: reply, ai: true });
        }
        gcTypingSeat = '';
        renderGroupChat();
      }
    } finally {
      gcBusy = false; gcTypingSeat = ''; gcAbort = false; gcAbortCtl = null;
      renderGroupChat();
    }
  }
  function gcShowTyping(seatId) {
    gcTypingSeat = seatId;
    renderGroupChat();
  }

  /* 방 대화를 소신·요에게 붙여넣기 좋게 한 덩어리 글로 */
  function gcSummaryText(chId) {
    const ch = GROUP_CHANNEL_MAP[chId] || { name: chId };
    const msgs = gcMsgs(chId).filter(function (m) { return m.who !== 'note'; });
    const lines = ['[조선 궁궐 단톡방 · ' + ch.name + ' · ' + new Date().toLocaleString('ko-KR') + ']'];
    msgs.forEach(function (m) {
      if (m.kind === 'brief') {
        lines.push('🌅 [오늘의 아침 조사 · ' + gcBriefDayLabel(m.brief || {}) + ']');
        lines.push(String(m.text || ''));
        return;
      }
      if (m.kind === 'consensus') {
        lines.push('🔥 [최종 합의 1안 · ' + ((m.by && GROUP_SEATS[m.by]) ? GROUP_SEATS[m.by].name : '신하') + ' 정리]');
        lines.push(String(m.text || ''));
        return;
      }
      lines.push(gcWho(m).name + ': ' + String(m.text || '').replace(/\n/g, '\n  '));
    });
    return lines.join('\n');
  }
  function gcCopy() {
    const ch = GROUP_CHANNEL_MAP[gcChannel];
    const n = gcMsgs(gcChannel).filter(function (m) { return m.who !== 'note'; }).length;
    if (!n) { toast('복사할 대화가 없사옵니다'); return; }
    const text = gcSummaryText(gcChannel);
    copyText(text).then(function () {
      toast('📋 ' + ch.name + ' 대화 ' + n + '개를 복사했사옵니다 — 소신·요에게 붙여넣으시오');
    }).catch(function () {
      window.prompt('아래 대화를 복사하시오', text);
    });
  }
  function gcExport(chId) {
    const ch = GROUP_CHANNEL_MAP[chId] || { name: chId };
    const msgs = gcMsgs(chId);
    if (!msgs.length) { toast('내보낼 대화가 없사옵니다'); return; }
    const text = gcSummaryText(chId) + '\n\n— 위 대화를 읽고 의견을 주시오.\n';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const d = new Date();
    const ymd = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
    const name = '단톡방_' + String(ch.name).replace(/^#/, '').replace(/\s+/g, '_') + '_' + ymd + '.txt';
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(href); }, 1500);
    toast('⬇ ' + name + ' 로 내보냈사옵니다');
  }
  function gcClear(chId) {
    const ch = GROUP_CHANNEL_MAP[chId] || { name: chId };
    const n = gcMsgs(chId).length;
    if (!n) { toast('이미 비어 있는 방이옵니다'); return; }
    if (!window.confirm('「' + ch.name + '」 방의 대화 ' + n + '개를 모두 지웁니다. 되돌릴 수 없소. 계속하시겠습니까?')) return;
    Store.clearGroupChat(chId);
    toast('「' + ch.name + '」 방을 비웠사옵니다');
    renderGroupChat();
  }
  function setGcChannel(id) {
    if (!GROUP_CHANNEL_MAP[id]) return;
    gcChannel = id;
    gcPinned = true;
    saveGcChannel();
    renderGroupChat();
  }
  function toggleGcTarget(id) {
    if (id === 'all') {
      const conn = gcConnectedIds();
      const allOn = conn.length > 0 && conn.every(function (sid) { return gcTargets[sid] !== false; });
      conn.forEach(function (sid) { gcTargets[sid] = !allOn; });
    } else if (GROUP_SEATS[id]) {
      if (!hasKey(id)) { toast('키 연결 시 참여 — ⚙️ 설정 → AI 비서'); return; }
      gcTargets[id] = !(gcTargets[id] !== false);
    } else return;
    saveGcTargets();
    renderGroupChat();
  }

  /* ======================= 💬 단톡방 gc3 — 업무분장 · 오늘 조사 · 의견 조율 → 최종 1안 ======================= */
  function loadGcManualBrief() {
    try {
      const o = JSON.parse(localStorage.getItem(GC_PREFIX + 'manualBrief') || 'null');
      return (o && typeof o === 'object' && o.text) ? o : null;
    } catch (e) { return null; }
  }
  function todayIso() {
    const d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function todayLabel() {
    const d = new Date();
    return todayIso() + ' (' + ['일', '월', '화', '수', '목', '금', '토'][d.getDay()] + ')';
  }

  /* --- 신하별 업무분장 (office/groupChatRoles.json) --- */
  function gcRolesFull() {
    const over = (state.groupChatRoles && state.groupChatRoles.roles && typeof state.groupChatRoles.roles === 'object') ? state.groupChatRoles.roles : {};
    const out = {};
    GROUP_ROLE_DEFAULTS.forEach(function (r) {
      const v = String(over[r.id] == null ? '' : over[r.id]).trim();
      out[r.id] = v || r.duty;
    });
    return out;
  }
  function gcRoleDuty(id) { return gcRolesFull()[id] || ''; }
  function renderGcRoles() {
    const box = $('#gcRolesBody');
    if (!box) return;
    const vals = gcRolesFull();
    if (box.getAttribute('data-built') !== '1') {
      box.innerHTML = GROUP_ROLE_DEFAULTS.map(function (r) {
        const lockHtml = r.id === 'claude'
          ? '<span class="gc-role-lock" data-lock="claude" title="키 연결 시 활성"' + (hasKey('claude') ? ' hidden' : '') + '>🔒</span>'
          : '';
        return '<div class="gc-role-row" style="--c:' + esc(r.color) + '">' +
          '<label class="gc-role-name" for="gcRole_' + esc(r.id) + '">' +
            '<span class="gc-role-mark"><span>' + esc(r.mark) + '</span></span>' +
            '<span>' + esc(r.name) + lockHtml + '</span>' +
          '</label>' +
          '<textarea class="gc-role-input" id="gcRole_' + esc(r.id) + '" data-role="' + esc(r.id) + '" rows="2" maxlength="160" aria-label="' + esc(r.name) + ' 업무분장">' + esc(vals[r.id]) + '</textarea>' +
        '</div>';
      }).join('');
      box.setAttribute('data-built', '1');
    }
    const lk = box.querySelector('[data-lock="claude"]');
    if (lk) lk.hidden = hasKey('claude');
    /* 입력 중인 칸은 건드리지 않고, 나머지만 저장된 값으로 맞춘다 */
    GROUP_ROLE_DEFAULTS.forEach(function (r) {
      const el = box.querySelector('[data-role="' + r.id + '"]');
      if (!el) return;
      if (document.activeElement === el || gcRolesEditDirty[r.id]) return;
      if (el.value !== vals[r.id]) el.value = vals[r.id];
    });
  }
  function saveGcRoles() {
    const box = $('#gcRolesBody');
    if (!box) return;
    const roles = {};
    GROUP_ROLE_DEFAULTS.forEach(function (r) {
      const el = box.querySelector('[data-role="' + r.id + '"]');
      const v = el ? String(el.value || '').replace(/\s+/g, ' ').trim() : '';
      roles[r.id] = v || r.duty;
      if (el) el.value = roles[r.id];
      gcRolesEditDirty[r.id] = false;
    });
    Store.setGroupChatRoles(roles);
    toast(Store.mode() === 'fb' ? '💾 업무분장을 저장했사옵니다 — office/groupChatRoles.json' : '💾 업무분장을 이 브라우저에 저장했사옵니다 (한지 모드)');
  }
  function ensureGcRoles() {
    const cur = state.groupChatRoles;
    if (cur && cur.roles && typeof cur.roles === 'object' && Object.keys(cur.roles).length) return;
    /* 저장된 적이 없으면 기본 업무분장을 실시간 DB에 한 번 올려 둔다 */
    Store.setGroupChatRoles(gcRolesFull());
  }

  /* --- 오늘의 아침 조사 (office/morningBrief.json) --- */
  function gcBriefHasContent(b) {
    return !!(b && typeof b === 'object' && (b.date || b.title || b.text || b.weather || b.channels || b.article));
  }
  function gcBrief() {
    if (gcBriefHasContent(state.morningBrief)) return state.morningBrief;
    if (gcBriefHasContent(gcManualBrief)) return gcManualBrief;
    return null;
  }
  function gcBriefDayLabel(b) {
    return (b && (b.dayLabel || b.date)) ? String(b.dayLabel || b.date) : todayLabel();
  }
  function gcBriefText(b) {
    if (!b || typeof b !== 'object') return '';
    const structured = b.weather || b.channels || b.article;
    if (!structured) return String(b.text || '').trim();
    const L = [];
    {
      const ttl = b.title ? String(b.title).replace(/^🌅\s*/, '').trim() : '';
      const day = gcBriefDayLabel(b);
      L.push(ttl ? (ttl.indexOf(day) >= 0 ? ttl : ttl + ' · ' + day) : ('오늘의 아침 조사 · ' + day));
    }
    if (b.weather) {
      const w = b.weather;
      let ws = '';
      if (w.summary) ws = String(w.summary);
      else if (Array.isArray(w.items)) ws = w.items.map(function (x) { return x.label + ' ' + x.value; }).join(' · ');
      if (w.air) ws += (ws ? ' / ' : '') + w.air;
      if (ws) L.push('[날씨·환경] ' + ws);
    }
    if (b.channels) {
      const c = b.channels;
      const parts = Array.isArray(c.items) ? c.items.map(function (x) {
        return x.name + ' ' + x.value + (x.note ? '(' + x.note + ')' : '');
      }).join(' · ') : '';
      let cs = '합계 ' + (c.totalNote || ('약 ' + (c.total || '') + '회')) + (parts ? ' — ' + parts : '');
      if (c.externalCommentsNote || typeof c.externalComments === 'number') cs += ' · ' + (c.externalCommentsNote || ('외부 댓글 ' + c.externalComments));
      if (c.measuredAt) cs += ' (' + c.measuredAt + ' 실측)';
      L.push('[4채널 현황] ' + cs);
    }
    if (b.article && (b.article.title || b.article.source || (b.article.facts && b.article.facts.length))) {
      const a = b.article;
      L.push('[오늘자 추천 기사] ' + [a.source, a.title].filter(Boolean).join(' — '));
      if (Array.isArray(a.facts)) a.facts.forEach(function (f) { L.push('  · ' + f); });
      if (a.related) L.push('  · ' + a.related);
      if (a.url) L.push('  · 출처: ' + a.url);
    }
    if (Array.isArray(b.notes) && b.notes.length) L.push('[참고] ' + b.notes.join(' / '));
    return L.join('\n');
  }
  function gcBriefCardHtml(m) {
    const b = (m.brief && typeof m.brief === 'object') ? m.brief : null;
    const day = gcBriefDayLabel(b || {});
    const structured = !!(b && (b.weather || b.channels || b.article));
    let body = '';
    if (structured) {
      let w = '';
      if (b.weather) {
        const items = Array.isArray(b.weather.items) ? b.weather.items : [];
        if (items.length) w += '<div class="gc-chips">' + items.map(function (x) {
          return '<span class="gc-chip-stat">' + esc(x.label) + ' <b>' + esc(x.value) + '</b></span>';
        }).join('') + '</div>';
        else if (b.weather.summary) w += '<p>' + esc(b.weather.summary) + '</p>';
        if (b.weather.air) w += '<p>🌫 ' + esc(b.weather.air) + '</p>';
      }
      let c = '';
      if (b.channels) {
        const cc = b.channels;
        const items = Array.isArray(cc.items) ? cc.items : [];
        c += '<div class="gc-chips">' + items.map(function (x) {
          return '<span class="gc-chip-stat">' + esc(x.name) + ' <b>' + esc(String(x.value)) + '</b>' + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</span>';
        }).join('') + '<span class="gc-chip-stat">합계 <b>' + esc(cc.totalNote || ('약 ' + (cc.total || '') + '회')) + '</b></span>' +
          '<span class="gc-chip-stat">' + esc(cc.externalCommentsNote || ('외부 댓글 ' + cc.externalComments)) + '</span></div>';
        if (cc.measuredAt) c += '<p>📊 ' + esc(cc.measuredAt) + ' 실측</p>';
      }
      let a = '';
      if (b.article) {
        const ar = b.article;
        a += '<p><b>' + esc([ar.source, ar.title].filter(Boolean).join(' — ')) + '</b></p>';
        if (Array.isArray(ar.facts) && ar.facts.length) a += '<ul class="gc-brief-list">' + ar.facts.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>';
        if (ar.related) a += '<p>↪ ' + esc(ar.related) + '</p>';
        if (ar.url) a += '<p class="gc-brief-link">' + esc(ar.url) + '</p>';
      }
      let notes = '';
      if (Array.isArray(b.notes) && b.notes.length) notes = '<div class="gc-brief-note">📝 ' + b.notes.map(function (n) { return esc(n); }).join(' · ') + '</div>';
      body = (w ? '<div class="gc-brief-sec"><h5>날씨 · 환경</h5>' + w + '</div>' : '') +
             (c ? '<div class="gc-brief-sec"><h5>4채널 현황</h5>' + c + '</div>' : '') +
             (a ? '<div class="gc-brief-sec"><h5>오늘자 추천 기사</h5>' + a + '</div>' : '') + notes;
    }
    if (!body) body = '<p class="gc-brief-raw">' + esc(m.text || '') + '</p>';
    const by = (b && b.author) ? String(b.author) : '영의정 소신';
    return '<div class="gc-card brief">' +
      '<div class="gc-card-head"><span>🌅</span><b>오늘의 아침 조사</b><span class="gc-card-date">' + esc(day) + '</span><span class="gc-card-by">' + esc(by) + ' · ' + timeOf(m.ts) + '</span></div>' +
      '<div class="gc-brief-body">' + body + '</div></div>';
  }

  /* --- 합의 카드 파싱·렌더 --- */
  const GC_ROLE_ORDER = ['sosin', 'gemini', 'muze', 'doseungji', 'claude'];
  function gcRoleKeyOf(label) {
    const s = String(label || '').replace(/\s+/g, ' ').trim();
    if (/소신|영의정/.test(s)) return 'sosin';
    if (/제미나이|제미니|gemini/i.test(s)) return 'gemini';
    if (/muze|뮤즈|무즈|대제학/i.test(s)) return 'muze';
    if (/도승지|hyeoni/i.test(s) || /^요\b/.test(s) || /^요[\s(]/.test(s)) return 'doseungji';
    if (/클로드|claude/i.test(s)) return 'claude';
    return '';
  }
  function parseConsensus(text) {
    const raw = String(text || '').replace(/\r/g, '').trim();
    const out = { raw: raw, conclusion: '', approval: '', roles: {}, matched: false };
    let mode = '';
    const concl = [], appr = [], roleLines = [];
    raw.split('\n').forEach(function (line0) {
      const line = line0.replace(/\*\*/g, '').trim();
      const head = line.replace(/^#+\s*/, '');
      let m;
      if ((m = head.match(/^\[\s*최종\s*1안\s*\]\s*(.*)$/))) { mode = 'concl'; out.matched = true; if (m[1]) concl.push(m[1].trim()); return; }
      if ((m = head.match(/^\[\s*역할별\s*할\s*일\s*\]\s*(.*)$/))) { mode = 'roles'; out.matched = true; if (m[1]) roleLines.push(m[1].trim()); return; }
      if ((m = head.match(/^\[\s*전하\s*승인\s*필요\s*\]\s*(.*)$/))) { mode = 'approve'; out.matched = true; if (m[1]) appr.push(m[1].trim()); return; }
      if (!line) return;
      if (mode === 'concl') concl.push(line);
      else if (mode === 'roles') roleLines.push(line);
      else if (mode === 'approve') appr.push(line);
    });
    out.conclusion = concl.join(' ').trim();
    out.approval = appr.join(' ').trim();
    roleLines.forEach(function (l) {
      const mm = l.match(/^[-•·*]?\s*([^:：]{1,30}?)\s*[:：]\s*(.+)$/);
      if (!mm) return;
      const key = gcRoleKeyOf(mm[1]);
      if (key && !out.roles[key]) out.roles[key] = mm[2].trim();
    });
    return out;
  }
  function gcConsensusCardHtml(m) {
    const p = parseConsensus(m.text);
    const bySeat = m.by && GROUP_SEATS[m.by] ? GROUP_SEATS[m.by].name : '신하';
    const head = '<div class="gc-card-head"><span>🔥</span><b>최종 합의 1안</b><span class="gc-card-by">의견 조율 3R · ' + esc(bySeat) + ' 정리 · ' + timeOf(m.ts) + '</span></div>';
    if (!p.matched && !p.conclusion && !Object.keys(p.roles).length) {
      return '<div class="gc-card consensus">' + head + '<div class="gc-cons-body"><p class="gc-cons-raw">' + gcFmt(m.text || '') + '</p></div></div>';
    }
    let rows = '';
    GC_ROLE_ORDER.forEach(function (rid) {
      const r = GROUP_ROLE_MAP[rid];
      const task = p.roles[rid] || (rid === 'claude' && !hasKey('claude') ? '키 연결 후 착수' : '—');
      rows += '<tr><td>' + esc(r.name.replace(/\s*\(@hyeoni606\)/, '')) + '</td><td>' + esc(task) + '</td></tr>';
    });
    let html = '<div class="gc-card consensus">' + head + '<div class="gc-cons-body">';
    if (p.conclusion) html += '<div class="gc-cons-concl"><span class="lbl">최종 1안 · 하나의 실행 결론</span><p>' + esc(p.conclusion) + '</p></div>';
    html += '<table class="gc-role-table"><thead><tr><th>역할</th><th>합의된 할 일</th></tr></thead><tbody>' + rows + '</tbody></table>';
    html += '<div class="gc-cons-appr"><span class="lbl">👑 전하 승인 필요</span><p>' + esc(p.approval || '없음') + '</p></div>';
    html += '</div></div>';
    return html;
  }
  function gcRoundDivHtml(round) {
    const label = GC_DEBATE_ROUNDS[round] || (round + 'R');
    return '<div class="gc-round-div" role="separator" aria-label="' + esc(label) + '"><span>' + esc(label) + '</span></div>';
  }

  /* --- 🌅 오늘 조사 불러오기 --- */
  async function loadMorningBrief() {
    if (gcBusy) { toast('신하들이 답하는 중이옵니다 — ⏹ 중단을 누른 뒤 다시 누르시오'); return; }
    let brief = null;
    try { brief = await Store.refreshMorningBrief(); } catch (e) { brief = null; }
    if (!gcBriefHasContent(brief) && gcBriefHasContent(state.morningBrief)) brief = state.morningBrief;
    if (!gcBriefHasContent(brief)) {
      gcPasteOpen = true;
      renderGroupChat();
      const box = $('#gcBriefPaste');
      if (box && box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const ta = $('#gcBriefPasteText');
      if (ta) ta.focus();
      toast('오늘 아침 조사가 아직 없사옵니다 — 붙여넣기 칸에 직접 넣거나, 잠시 뒤 다시 누르시오');
      return;
    }
    gcPasteOpen = false;
    postBriefToMorning(brief);
  }
  function postBriefToMorning(brief) {
    if (gcChannel !== 'morning') { gcChannel = 'morning'; saveGcChannel(); }
    gcPinned = true;
    const key = String(brief.date || '') + '|' + String(brief.updatedAt || 0);
    const already = gcMsgs('morning').some(function (m) { return m.kind === 'brief' && m.briefKey === key; });
    if (already) {
      renderGroupChat();
      toast('오늘 조사는 이미 #아침-편집회의 에 올라 있사옵니다 — 🔥 조율→1안 을 누르시오');
      return;
    }
    Store.addGroupMsg('morning', {
      who: 'brief', kind: 'brief', briefKey: key, brief: brief,
      name: '오늘의 아침 조사', mark: '🌅', color: '#1e3a5f', text: gcBriefText(brief)
    });
    const old = brief.date && brief.date !== todayIso();
    toast(old ? ('⚠️ 오늘 자가 아니라 ' + brief.date + ' 자 조사이옵니다 — #아침-편집회의 에 올렸사옵니다') : '🌅 오늘 조사를 #아침-편집회의 에 올렸사옵니다 — 이제 🔥 조율→1안 을 누르시오');
    renderGroupChat();
  }
  function applyBriefPaste() {
    const ta = $('#gcBriefPasteText');
    const raw = ta ? String(ta.value || '').trim() : '';
    if (!raw) { toast('붙여넣을 아침 조사 내용을 먼저 적어 주시오'); return; }
    gcManualBrief = {
      date: todayIso(), dayLabel: todayLabel(), title: '🌅 오늘의 아침 조사',
      author: '전하 직접 입력', manual: true, text: raw, updatedAt: nowMs()
    };
    try { localStorage.setItem(GC_PREFIX + 'manualBrief', JSON.stringify(gcManualBrief)); } catch (e) { /* 무시 */ }
    gcPasteOpen = false;
    if (ta) ta.value = '';
    postBriefToMorning(gcManualBrief);
  }

  /* --- 🔥 의견 조율 → 최종 1안 (3라운드) --- */
  function gcDebateFacts(brief) {
    if (!gcBriefHasContent(brief)) {
      return '· (불러온 아침 조사가 없사옵니다 — 수치·통계·기사·날짜·출처를 절대 지어내지 말고, 필요한 수치는 "조사에 없어 확인이 필요하오"라고만 말하시오.)';
    }
    return gcBriefText(brief) + '\n(※ 위 아침 조사에 적힌 사실·수치만 이 회의의 유일한 사실 근거이옵니다. 여기에 없는 수치·통계·기온·환자 수·조회수·날짜·기사·출처를 절대 지어내지 마시오. 모르면 "조사에 없어 확인이 필요하오"라고 밝히시오.)';
  }
  function gcDebateRoles() {
    return GROUP_ROLE_DEFAULTS.map(function (r) {
      const lock = (r.id === 'claude' && !hasKey('claude')) ? ' (키 미연결)' : '';
      return '- ' + r.name + lock + ': ' + gcRoleDuty(r.id);
    }).join('\n');
  }
  function gcAgendaOf(chId) {
    const msgs = gcMsgs(chId);
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].who === 'master' && msgs[i].text) return String(msgs[i].text).trim();
    }
    return '';
  }
  function gcDebateContextOf(chId) {
    const msgs = gcMsgs(chId).filter(function (m) { return m.who !== 'note'; }).slice(-12);
    if (!msgs.length) return '· (아직 방에 말풍선이 없사옵니다.)';
    const lines = msgs.map(function (m) {
      if (m.kind === 'brief') return '[오늘의 아침 조사 카드] ' + gcBriefDayLabel(m.brief || {}) + ' — ' + String(m.text || '').replace(/\n/g, ' / ').slice(0, 700);
      if (m.kind === 'consensus') return '[지난 최종 합의 1안] ' + String(m.text || '').replace(/\s+/g, ' ').slice(0, 500);
      return (m.who === 'master' ? '전하' : gcWho(m).name) + ': ' + String(m.text || '').replace(/\n/g, ' ');
    }).join('\n');
    return lines.length > 3200 ? '…' + lines.slice(-3200) : lines;
  }
  function gcDebateSys(ch, seatId, duty, phase) {
    const seat = GROUP_SEATS[seatId];
    return '당신은 조선 궁궐 피클 비서실 단톡방 "' + ch.name + '" 방의 의견 조율 회의에 참석한 ' + seat.name + '이옵니다. ' +
      '담당 업무분장: ' + duty + '. 전하를 "전하"라 부르고, 간결한 사극 어투("~하옵니다", "~소서")로 말하시오. ' +
      '반드시 사용자 메시지가 이끄는 형식(표지)을 그대로 따르시오. ' +
      '사실 근거는 오직 사용자가 준 "오늘의 아침 조사"에 적힌 내용뿐이옵니다. 거기에 없는 수치·통계·기온·환자 수·조회수·날짜·기사 제목·출처를 절대 지어내지 마시오. 필요한 사실이 없으면 "조사에 없어 확인이 필요하오"라고 밝히시오. ' +
      (phase === 3 ? '짧게 다듬어 최종 합의 1안만 정리하시오.' : '자기 이름은 맨 앞에 붙이지 마시오.');
  }
  function gcR1Prompt(ch, seatId, agenda, ctx, facts, roles) {
    const seat = GROUP_SEATS[seatId];
    const duty = gcRoleDuty(seatId);
    return '[의견 조율 · 1라운드 — 각자 의견]\n' +
      '방: ' + ch.name + ' — ' + ch.topic + '\n\n' +
      '[전하의 최신 말씀(안건)]\n' + (agenda || '(전하가 따로 적지 않았사옵니다 — 오늘 아침 조사를 바탕으로 오늘의 콘텐츠·업무 1안을 정하시오.)') + '\n\n' +
      '[최근 방 대화]\n' + ctx + '\n\n' +
      '[오늘의 아침 조사 — 유일한 사실 근거]\n' + facts + '\n\n' +
      '[신하별 업무분장]\n' + roles + '\n\n' +
      '지금은 ' + seat.name + '의 차례이옵니다. 다른 신하의 1라운드 발언은 아직 보지 못한 상태이오니, 오직 당신의 업무분장("' + duty + '") 관점에서 이 안건에 대한 독립 의견을 제시하시오.\n' +
      '- 3~5줄, 260자 이내, 사극 어투.\n' +
      '- 아침 조사에 있는 수치만 인용하고, 없는 수치·사실은 지어내지 마시오.\n' +
      '- "우의정 제미나이:" 처럼 자기 이름을 앞에 붙이지 마시오.';
  }
  function gcR2Prompt(ch, seatId, agenda, facts, roles, r1, r2) {
    const seat = GROUP_SEATS[seatId];
    const others = r1.filter(function (x) { return x.seat !== seatId; });
    const lines1 = r1.map(function (x) { return '- ' + GROUP_SEATS[x.seat].name + ': ' + x.text; }).join('\n') || '(없음)';
    const lines2 = r2.map(function (x) { return '- ' + GROUP_SEATS[x.seat].name + ': ' + x.text; }).join('\n') || '(아직 없음)';
    const peerRule = others.length
      ? '1라운드의 다른 신하 발언 중 최소 한 명을 그 이름 그대로(예: "' + GROUP_SEATS[others[0].seat].name + '") 짚어, 그 발언의 어느 부분에 해당하는지 [동의]·[반대]·[보완] 중 태도를 대괄호 표시와 함께 밝히시오. 태도 표시는 문장 앞에 그대로 쓰시오.'
      : '이 방에는 당신 말고 다른 발언자가 없사옵니다. 당신의 1라운드 의견을 스스로 짚어 [보완] 또는 [반대]할 점을 대괄호 표시와 함께 밝히시오.';
    return '[의견 조율 · 2라운드 — 동의·반대·보완]\n' +
      '방: ' + ch.name + '\n안건: ' + (agenda || '오늘 아침 조사 기반 오늘의 1안') + '\n\n' +
      '[1라운드 · 각자 의견]\n' + lines1 + '\n\n' +
      '[2라운드 · 지금까지 나온 발언]\n' + lines2 + '\n\n' +
      '[오늘의 아침 조사 — 유일한 사실 근거]\n' + facts + '\n\n' +
      '[신하별 업무분장]\n' + roles + '\n\n' +
      '지금은 ' + seat.name + '의 차례이옵니다. ' + peerRule + '\n' +
      '- 반대·보완의 근거는 아침 조사 팩트 또는 당신의 업무분장("' + gcRoleDuty(seatId) + '") 관점에서만 대시오.\n' +
      '- 아침 조사에 없는 수치·통계·기사·출처는 절대 지어내지 마시오.\n' +
      '- 3~5줄, 260자 이내, 사극 어투. 자기 이름은 앞에 붙이지 마시오.';
  }
  function gcR3Prompt(ch, seatId, agenda, facts, roles, r1, r2) {
    const seat = GROUP_SEATS[seatId];
    const lines1 = r1.map(function (x) { return '- ' + GROUP_SEATS[x.seat].name + ': ' + x.text; }).join('\n') || '(없음)';
    const lines2 = r2.map(function (x) { return '- ' + GROUP_SEATS[x.seat].name + ': ' + x.text; }).join('\n') || '(없음)';
    return '[의견 조율 · 3라운드 — 최종 합의 1안]\n' +
      '방: ' + ch.name + '\n안건: ' + (agenda || '오늘 아침 조사 기반 오늘의 1안') + '\n\n' +
      '[1라운드 · 각자 의견]\n' + lines1 + '\n\n' +
      '[2라운드 · 동의·반대·보완]\n' + lines2 + '\n\n' +
      '[오늘의 아침 조사 — 유일한 사실 근거]\n' + facts + '\n\n' +
      '[신하별 업무분장]\n' + roles + '\n\n' +
      '지금은 ' + seat.name + '으로서 위 토론 전체를 아울러 "하나의 실행 결론(최종 1안)"을 정리하오. 갈린 의견은 조율해 하나로 모으시오.\n' +
      '반드시 아래 세 표지와 형식 그대로만 출력하시오. 머리말·맺음말·다른 제목은 쓰지 마시오.\n\n' +
      '[최종 1안]\n(한 문장 실행 결론)\n\n' +
      '[역할별 할 일]\n' +
      '- 영의정 소신: (할 일 한 줄)\n' +
      '- 우의정 제미나이: (할 일 한 줄)\n' +
      '- 대제학 Muze: (할 일 한 줄)\n' +
      '- 도승지 요: (할 일 한 줄)\n' +
      '- 좌의정 클로드: (할 일 한 줄 — 키 미연결이면 "키 연결 후 착수" 취지)\n\n' +
      '[전하 승인 필요]\n(전하가 승인·결정해야 할 일 한 줄 — 없으면 "없음")\n\n' +
      '규칙: 각 역할의 할 일은 위 [신하별 업무분장]을 따르시오. 아침 조사에 없는 수치·사실·출처를 지어내지 마시오. 전체 600자 이내, 사극 어투.';
  }
  async function gcDebateCall(ch, seatId, sys, prompt, maxTokens) {
    gcAbortCtl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    try {
      const reply = await callAI([{ role: 'user', content: prompt }], seatId, {
        sys: sys,
        maxTokens: maxTokens || 700,
        signal: gcAbortCtl ? gcAbortCtl.signal : undefined
      });
      return String(reply || '').trim();
    } catch (err) {
      if (gcAbort) return '';
      const msg = (err && err.message) ? err.message : '응답을 받지 못했사옵니다';
      Store.addGroupMsg(ch.id, { who: 'note', text: '⚠️ ' + GROUP_SEATS[seatId].name + '의 응답을 얻지 못했사옵니다 — ' + msg });
      toast(GROUP_SEATS[seatId].name + ': ' + msg);
      return '';
    } finally {
      gcAbortCtl = null;
    }
  }
  async function runGcDebate() {
    if (gcBusy) { toast('신하들이 답하는 중이옵니다 — ⏹ 중단을 누르거나 답이 끝나기를 기다리시오'); return; }
    const ch = GROUP_CHANNEL_MAP[gcChannel] || GROUP_CHANNELS[0];
    const connected = gcConnectedIds();
    const selected = gcSelectedIds();
    if (!connected.length) { toast('AI 열쇠가 없사옵니다 — ⚙️ 설정 → AI 비서에 제미나이·Muze·클로드 열쇠를 넣으시오'); return; }
    if (!selected.length) { toast('조율할 신하가 아무도 선택되지 않았사옵니다 — 위 칩에서 고르시오'); return; }
    const brief = gcBrief();
    const agenda = gcAgendaOf(ch.id);
    const ctx = gcDebateContextOf(ch.id);
    const facts = gcDebateFacts(brief);
    const roles = gcDebateRoles();
    const debateId = uid();
    const total = selected.length;
    gcBusy = true; gcAbort = false; gcDebating = true; gcPinned = true;
    gcDebateStep = '🔥 조율 준비 중…';
    renderGroupChat();
    const r1 = [], r2 = [];
    const shortSeat = function (id) { return GROUP_SEATS[id].name.replace(/^(우의정|대제학|좌의정)\s*/, ''); };
    try {
      /* 1R — 각자 의견 (독립) */
      for (let i = 0; i < selected.length; i++) {
        if (gcAbort) break;
        const seatId = selected[i];
        gcDebateStep = '🔥 ' + GC_DEBATE_ROUNDS[1] + ' · ' + shortSeat(seatId) + ' (' + (i + 1) + '/' + total + ')';
        gcTypingLbl = '의견 작성 중 · 1R';
        gcShowTyping(seatId);
        if (i > 0) await gcSleep(700 + Math.floor(Math.random() * 400));
        if (gcAbort) break;
        const reply = await gcDebateCall(ch, seatId, gcDebateSys(ch, seatId, gcRoleDuty(seatId), 1), gcR1Prompt(ch, seatId, agenda, ctx, facts, roles), 700);
        if (gcAbort) break;
        if (reply) {
          r1.push({ seat: seatId, text: reply });
          gcTypingSeat = ''; gcTypingLbl = '';
          Store.addGroupMsg(ch.id, { who: seatId, name: GROUP_SEATS[seatId].name, mark: GROUP_SEATS[seatId].mark, color: GROUP_SEATS[seatId].color, text: reply, ai: true, debateId: debateId, round: 1 });
        }
        gcTypingSeat = ''; gcTypingLbl = '';
        renderGroupChat();
      }
      /* 2R — 동의·반대·보완 (서로 이름을 짚어) */
      if (!gcAbort && r1.length) {
        for (let i = 0; i < selected.length; i++) {
          if (gcAbort) break;
          const seatId = selected[i];
          gcDebateStep = '🔥 ' + GC_DEBATE_ROUNDS[2] + ' · ' + shortSeat(seatId) + ' (' + (i + 1) + '/' + total + ')';
          gcTypingLbl = '반응 검토 중 · 2R';
          gcShowTyping(seatId);
          if (i > 0) await gcSleep(700 + Math.floor(Math.random() * 400));
          if (gcAbort) break;
          const reply = await gcDebateCall(ch, seatId, gcDebateSys(ch, seatId, gcRoleDuty(seatId), 2), gcR2Prompt(ch, seatId, agenda, facts, roles, r1, r2), 700);
          if (gcAbort) break;
          if (reply) {
            r2.push({ seat: seatId, text: reply });
            gcTypingSeat = ''; gcTypingLbl = '';
            Store.addGroupMsg(ch.id, { who: seatId, name: GROUP_SEATS[seatId].name, mark: GROUP_SEATS[seatId].mark, color: GROUP_SEATS[seatId].color, text: reply, ai: true, debateId: debateId, round: 2 });
          }
          gcTypingSeat = ''; gcTypingLbl = '';
          renderGroupChat();
        }
      }
      /* 3R — 최종 합의 1안 (선택된 신하 중 첫째가 정리, 실패하면 다음 신하) */
      if (!gcAbort && r1.length) {
        let done = false;
        for (let i = 0; i < selected.length && !done; i++) {
          if (gcAbort) break;
          const fin = selected[i];
          gcDebateStep = '🔥 ' + GC_DEBATE_ROUNDS[3] + ' · ' + shortSeat(fin) + ' 정리 중';
          gcTypingLbl = '최종 합의 정리 중 · 3R';
          gcShowTyping(fin);
          await gcSleep(600 + Math.floor(Math.random() * 300));
          if (gcAbort) break;
          const reply = await gcDebateCall(ch, fin, gcDebateSys(ch, fin, gcRoleDuty(fin), 3), gcR3Prompt(ch, fin, agenda, facts, roles, r1, r2), 1300);
          if (gcAbort) break;
          if (reply) {
            gcTypingSeat = ''; gcTypingLbl = '';
            Store.addGroupMsg(ch.id, { who: 'consensus', kind: 'consensus', by: fin, name: GROUP_SEATS[fin].name, mark: '결', color: '#a3261d', text: reply, ai: true, debateId: debateId, round: 3 });
            done = true;
          }
          gcTypingSeat = ''; gcTypingLbl = '';
          renderGroupChat();
        }
      }
      if (gcAbort) {
        Store.addGroupMsg(ch.id, { who: 'note', text: '⏹ 전하의 명으로 의견 조율을 멈추었사옵니다.' });
      } else if (!r1.length) {
        Store.addGroupMsg(ch.id, { who: 'note', text: '⚠️ 의견 조율을 시작하지 못했사옵니다 — 신하들의 응답을 받지 못했사옵니다. 잠시 뒤 다시 시도하시오.' });
      }
    } finally {
      gcBusy = false; gcDebating = false; gcDebateStep = ''; gcTypingSeat = ''; gcTypingLbl = ''; gcAbort = false; gcAbortCtl = null;
      renderGroupChat();
    }
  }

  /* --- 어전 어명에 대한 신하의 즉시 회신 --- */
  let orderBusy = false;
  let lastReply = null;

  function shorten(s, n) {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
  }

  async function answerOrder(title) {
    /* 저장된 키가 있는 정승이 답한다 — 둘 다 있으면 제미나이 먼저 */
    const who = pickResponder();
    if (!who) {
      /* 어명 등록은 그대로 두고, 열쇠 설정만 안내한다 */
      toast('어명은 내려졌습니다 — ⚙️ 설정 → AI 비서에 정승이나 대제학 Muze의 열쇠를 넣으면 바로 대답합니다');
      return;
    }
    const seat = AI_SEATS[who];
    if (orderBusy) {
      toast('앞선 어명에 답하는 중이옵니다. 회신이 오면 다시 내리시오.');
      return;
    }
    orderBusy = true;
    const startedAt = nowMs();
    lastReply = { title: title, text: '', state: 'waiting', ts: startedAt, error: '', by: who };
    renderDesk();
    /* 전하의 지시 연출(‘명을 받들겠사옵니다’) 뒤에 진행 말풍선을 띄운다 */
    const progress = setTimeout(function () {
      if (lastReply && lastReply.state === 'waiting') Stage.sayTo(who, '살피는 중이옵니다…', 120000);
    }, 700);
    /* 답이 연출보다 빨리 와도 말풍선이 덮이지 않게 최소 간격을 둔다 */
    function showReply(text, ms) {
      const wait = Math.max(0, 900 - (nowMs() - startedAt));
      setTimeout(function () { Stage.sayTo(who, text, ms, true); }, wait);
    }
    try {
      Store.addChat({ who: 'master', text: '📜 어명 · ' + title });
      const reply = await callAI(collectHistory().slice(-6), who);
      clearTimeout(progress);
      Store.addChat({ who: who, name: seat.name, mark: seat.mark, color: seat.color, text: reply, ai: true });
      lastReply = { title: title, text: reply, state: 'done', ts: nowMs(), error: '', by: who };
      showReply('📜 ' + seat.name + ' · ' + shorten(reply, 40), 9000);
      if (active !== 'throne') toast(seat.name + '이(가) 어명에 회신을 올렸습니다');
    } catch (err) {
      clearTimeout(progress);
      const msg = (err && err.message) ? err.message : 'AI 응답을 받지 못했습니다';
      lastReply = { title: title, text: '', state: 'error', ts: nowMs(), error: msg, by: who };
      showReply(seat.name + '의 답을 얻지 못했사옵니다', 6000);
      toast(msg);
    } finally {
      orderBusy = false;
      renderDesk();
    }
  }

  /* --- 어전 --- */
  function renderDesk() {
    const rb = $('#orderReply');
    if (rb) {
      const bySeat = (lastReply && lastReply.by) ? AI_SEATS[lastReply.by] : null;
      const byName = bySeat ? bySeat.name : '정승';
      if (!lastReply) rb.innerHTML = '';
      else if (lastReply.state === 'waiting') {
        rb.innerHTML = '<div class="reply-card"><div class="reply-head">' + esc(byName) + ' · 회신 준비 중</div>' +
          '<div class="reply-body dim">아뢰오, 살피는 중이옵니다…</div></div>';
      } else if (lastReply.state === 'error') {
        rb.innerHTML = '<div class="reply-card err"><div class="reply-head">' + esc(byName) + ' · 회신 실패</div>' +
          '<div class="reply-body">' + esc(lastReply.error) + '</div></div>';
      } else {
        rb.innerHTML = '<div class="reply-card"><div class="reply-head">' + esc(byName) + '의 회신 · ' + timeOf(lastReply.ts) + '</div>' +
          '<div class="reply-body">' + esc(lastReply.text) + '</div>' +
          '<div class="reply-foot">어명 · ' + esc(shorten(lastReply.title, 40)) + '</div></div>';
      }
    }
    const box = $('#deskStats');
    if (box) {
      const open = boardList().filter(function (b) { return b.status === 'open'; }).length;
      const doing = boardList().filter(function (b) { return b.status === 'doing'; }).length;
      const working = pickles().filter(function (p) { return p.status === 'working'; }).length;
      const recent = chatList().length;
      box.innerHTML =
        '<div class="stat"><span class="stat-n">' + open + '</span><span class="stat-l">내려진 어명</span></div>' +
        '<div class="stat"><span class="stat-n">' + doing + '</span><span class="stat-l">진행 중</span></div>' +
        '<div class="stat"><span class="stat-n">' + working + '</span><span class="stat-l">집무 중인 비서</span></div>' +
        '<div class="stat"><span class="stat-n">' + recent + '</span><span class="stat-l">대청마루 대화</span></div>';
    }
    const ul = $('#orderList');
    if (ul) {
      const items = boardList().slice(0, 4);
      ul.innerHTML = items.length ? items.map(function (b) {
        const owner = pickleInfo(b.owner);
        return '<li class="slip"><span class="slip-state ' + esc(b.status) + '">' + BOARD_LABEL[b.status] + '</span>' +
          '<span class="slip-title">' + esc(b.title) + '</span>' +
          '<span class="slip-meta">' + esc(owner.name) + ' · ' + dateOf(b.ts) + '</span></li>';
      }).join('') : '<li class="empty small">아직 내려진 어명이 없습니다.</li>';
    }
  }

  /* --- 홍문관: 삼정승 명부·상태 바 --- */
  function renderRosterBar() {
    const box = $('#rosterBar');
    if (!box) return;
    if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('staff-name-input')) return;
    box.innerHTML = pickles().map(function (p) {
      const working = p.status === 'working';
      return '' +
        '<div class="rb">' +
        '<img src="' + esc(spriteSrc(p.id)) + '" alt="" class="rb-img">' +
        '<div class="rb-main">' +
        '<b class="rb-name">' + esc(p.name) + '</b>' +
        '<button class="rb-status ' + (working ? 'on' : '') + '" type="button" data-action="status" data-pickle="' + esc(p.id) + '" aria-pressed="' + (working ? 'true' : 'false') + '">' +
        '<i class="rb-dot ' + esc(p.status || 'idle') + '"></i>' + (working ? '집무' : '대기') + '</button>' +
        '</div>' +
        '<button class="rb-copy" type="button" data-action="aitoken" data-pickle="' + esc(p.id) + '" title="AI 전용 주소 복사">AI 주소</button>' +
        '</div>';
    }).join('');
  }

  /* --- 홍문관: 일감 진행판 + 상소문 보관함 --- */
  function renderLibrary() {
    renderRosterBar();
    const sel = $('#taskOwner');
    if (sel && !sel.options.length) {
      sel.innerHTML = pickles().map(function (p) {
        return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>';
      }).join('');
    }
    const cols = $('#boardCols');
    if (cols) {
      const items = boardList();
      const groups = [
        { key: 'open', label: '할 일', hint: '어명·안건' },
        { key: 'doing', label: '진행 중', hint: '집무 중' },
        { key: 'done', label: '완료', hint: '아뢴 일' }
      ];
      cols.innerHTML = groups.map(function (g) {
        const list = items.filter(function (b) { return b.status === g.key; });
        const cards = list.length ? list.map(function (b) {
          const owner = pickleInfo(b.owner);
          const ownerOpts = pickles().map(function (p) {
            return '<option value="' + esc(p.id) + '"' + (p.id === b.owner ? ' selected' : '') + '>' + esc(p.name) + '</option>';
          }).join('');
          return '<div class="bcard">' +
            '<div class="bcard-title">' + esc(b.title) + '</div>' +
            '<div class="bcard-meta">' +
            '<select class="slip-owner" data-owner="' + esc(b.id) + '" aria-label="담당 정승">' + ownerOpts + '</select>' +
            '<span>' + dateOf(b.ts) + '</span>' +
            '<button class="icon-btn" data-action="del-board" data-item="' + esc(b.id) + '" aria-label="지우기">✕</button>' +
            '</div>' +
            '<button class="bcard-move ' + esc(b.status) + '" type="button" data-action="cycle" data-item="' + esc(b.id) + '">' +
            (b.status === 'open' ? '▶ 진행으로' : (b.status === 'doing' ? '✓ 완료로' : '↺ 되돌리기')) + '</button>' +
            '</div>';
        }).join('') : '<p class="empty small">없습니다.</p>';
        return '<section class="bcol ' + g.key + '"><h4>' + g.label + '<span>' + list.length + '</span><small>' + g.hint + '</small></h4>' + cards + '</section>';
      }).join('');
    }
    const ml = $('#memoList');
    if (ml) {
      const items = memoList();
      ml.innerHTML = items.length ? items.map(function (m) {
        const body = memoBody(m);
        const lines = body.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
        const head = m.title || lines[0] || '(빈 상소문)';
        const rest = m.title ? lines.join('\n') : lines.slice(1).join('\n');
        const short = body.length <= 90;
        const who = m.author ? '<span class="memo-author">' + esc(m.author) + '</span>' : '';
        return '<li class="memo"><details class="memo-d"' + (short ? ' open' : '') + '>' +
          '<summary><span class="memo-text">' + esc(head) + '</span>' + who +
          '<span class="memo-meta">' + dateOf(m.ts) + ' ' + timeOf(m.ts) + '</span>' +
          '<button class="icon-btn" data-action="del-memo" data-item="' + esc(m.id) + '" aria-label="지우기">✕</button></summary>' +
          (rest ? '<div class="memo-body">' + esc(rest) + '</div>' : '') +
          '</details></li>';
      }).join('') : '<li class="empty small">상소문이 없습니다.</li>';
    }
  }

  /* --- 집현전: 삼정승 회의 --- */
  const MEET_SYS = {
    gemini: '당신은 조선 궁궐 집현전의 회의에 나온 우의정 "제미나이"입니다. 속도와 실용을 맡아, 바로 오늘 해볼 수 있는 아이디어와 빠른 초안 위주로 의견을 올립니다. 전하를 "전하"라 부르고, 사극 말투로 간결하게, 번호 없이 3~5줄로만 아뢰시오. 사실과 실무 정보는 정확히 전합니다.',
    claude: '당신은 조선 궁궐 집현전의 회의에 나온 좌의정 "클로드"입니다. 전략과 검토를 맡아, 전체 그림·우선순위·위험과 빠지기 쉬운 함정을 짚으며 의견을 올립니다. 전하를 "전하"라 부르고, 사극 말투로 간결하게, 번호 없이 3~5줄로만 아뢰시오. 사실과 실무 정보는 정확히 전합니다.',
    muze: '당신은 조선 궁궐 집현전의 회의에 나온 대제학 "Muze"입니다. 문장과 창작, 기획을 맡아, 표현과 구성·이름·문구를 다듬고 이야기를 어떻게 풀어낼지 의견을 올립니다. 전하를 "전하"라 부르고, 사극 말투로 간결하게, 번호 없이 3~5줄로만 아뢰시오. 사실과 실무 정보는 정확히 전합니다.'
  };
  const MEET_FINAL_SYS = '당신은 조선 궁궐 집현전의 의결을 정리하는 신하입니다. 아래에는 전하의 안건과, 정승·대제학·영의정 소신·도승지 요가 여러 라운드에 걸쳐 주고받은 토론 전체가 있습니다. 1라운드의 입장 발표뿐 아니라 2라운드 이후의 반론·보완·절충까지 모두 반영해, 갈린 의견이 어떻게 좁혀졌는지 밝히고 영의정 소신이 실제로 실행할 역할까지 염두에 두어 전하께 올릴 최종 통합 의견을 작성하시오. 반드시 다음 두 표지를 그대로 써서 두 부분으로 나누시오.\n[요약]\n(두세 문장으로 핵심만 — 무엇이 합의되고 무엇이 남았는지)\n[추천 실행안]\n(1. 2. 3. 세 가지 이내, 각 한 줄) 전하께서 회의 중간에 보태신 말씀이 있으면 그것을 가장 앞에 두고, 요약 첫머리에 어떻게 반영했는지 한 줄로 밝히시오.';

  function roleOf(seat) {
    return (MEET_SEATS[seat] && MEET_SEATS[seat].role) || '정승';
  }

  /* 다자 상호 토론 — 1라운드 입장 발표 뒤 2~5라운드를 이어 붙인다 */
  const MEET_MAX_ROUNDS = 5;
  /* 영의정 소신(sosin)·도승지 요(doseungji)는 브라우저 열쇠 없이 각자의 자리에서
     5분 주기로 의견을 올린다. 그래서 라운드마다 이 둘의 합류를 기다렸다가 다음 라운드로 간다. */
  const MEET_JOIN_SEATS = ['sosin', 'doseungji'];
  const MEET_WAIT_MS = 5 * 60 * 1000;            /* 라운드마다 기다리는 시간 */
  /* 1라운드 첫 합류는 5분 주기 감시가 한 번은 걸리도록 조금 길게 잡는다 */
  const MEET_FIRST_WAIT_MS = 7 * 60 * 1000;
  const MEET_DRIVER_STALE_MS = 2 * 60 * 1000;    /* 이만큼 조용하면 다른 화면이 이어받는다 */
  const MEET_HOST = 'h-' + uid();                /* 이 화면이 회의를 끌고 가는 표식 */
  const MEET_ROUND_TITLE = {
    1: '입장 발표',
    2: '상호 반론·보완',
    3: '재반박·절충',
    4: '실행 쟁점 좁히기',
    5: '최종 합의·다듬기'
  };
  const MEET_ROUND_RULE = {
    2: '동료의 이름(예: "좌의정 클로드 대감")을 최소 한 사람 짚어, 그 말 중 좋은 점은 인정하고 위험하거나 빠진 점은 반론하시오. 이어 네가 어떻게 보완할지 한 줄로 내시오.',
    3: '앞 라운드에서 네게 온 반론을 정면으로 받아, 남은 이견을 재반박하거나 절충점으로 좁히시오. 동료의 이름을 반드시 짚으시오.',
    4: '실행 쟁점만 남기시오 — 무엇을 누가 언제까지, 비용과 위험은 무엇인지. 갈린 항목은 실행 가능한 수준으로 좁히고, 남는 위험을 한 가지 밝히시오.',
    5: '새 주장을 더 늘리지 말고, 1~4라운드에서 합의된 점과 남은 쟁점을 추려 전하께 올릴 결론의 뼈대를 다드미시오. 동료의 이름을 한 번 짚어 합의를 표하시오.'
  };

  function meetRoundTitle(n) { return MEET_ROUND_TITLE[n] || '토론'; }
  function seatName(seat) { return (MEET_SEATS[seat] && MEET_SEATS[seat].name) || seat; }
  function opText(op) { return (op && op.state === 'done' && op.text) ? String(op.text) : ''; }
  function meetRounds(m) { return (m && m.rounds && m.rounds.length) ? m.rounds : []; }
  /* 끝난 라운드 수 — 1라운드는 기존 opinions 칸을 그대로 쓴다(옛 회의록 호환) */
  function meetRoundCount(m) { return 1 + meetRounds(m).length; }
  /* 지금까지 발언이 오른 자리 — 브라우저 AI 뿐 아니라 소신·도승지가 올린 발언도 함께 센다 */
  function meetSpokeSeats(m) {
    return MEET_SEAT_ORDER.filter(function (s) {
      if (m && m.opinions && opText(m.opinions[s])) return true;
      return meetRounds(m).some(function (r) { return opText(r.items && r.items[s]); });
    });
  }
  /* 이 자리에 함께 토론하는 신하들(발언이 오른 사람) */
  function meetMateSeats(m, seat) {
    return meetSpokeSeats(m).filter(function (s) { return s !== seat; });
  }
  /* 한 사람만 열쇠가 있으면 동료 대신 자기 앞선 말을 비판하게 한다 */
  const MEET_SOLO_RULE = {
    2: '네 1라운드 의견에서 가장 약한 곳을 스스로 짚어, 무엇이 위험하고 어떻게 보완할지 아뢰시오.',
    3: '앞 라운드의 네 보완안을 다시 반박하거나 절충점으로 좁히시오.',
    4: '실행 쟁점만 남기시오 — 무엇을 누가 언제까지, 비용과 위험은 무엇인지. 남는 위험을 한 가지 밝히시오.',
    5: '새 주장을 늘리지 말고, 1~4라운드에서 좁혀진 결론의 뼁대를 다드미시오.'
  };
  function meetRoundRule(seat, n, mates) {
    if (!mates || !mates.length) return MEET_SOLO_RULE[n] || MEET_SOLO_RULE[5];
    return MEET_ROUND_RULE[n] || MEET_ROUND_RULE[5];
  }

  /* --- 소신·도승지 합류 대기 --- */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /* 한 라운드의 발언 칸 — 1라운드는 opinions, 2~5라운드는 rounds[n-2].items */
  function meetRoundItems(m, n) {
    if (!m) return {};
    if (Number(n) <= 1) return m.opinions || {};
    const r = meetRounds(m)[Number(n) - 2];
    return (r && r.items) || {};
  }
  /* 이 자리가 지금까지 어느 라운드에서든 발언을 올렸는가 */
  function meetSeatJoined(m, seat) {
    if (opText(m && m.opinions && m.opinions[seat])) return true;
    return meetRounds(m).some(function (r) { return opText(r.items && r.items[seat]); });
  }
  /* 이 라운드에서 기다릴 자리 — 1라운드는 둘 다, 2라운드부터는 한 번이라도 합류한 자리만.
     한 번도 못 온 자리를 5라운드까지 매번 기다리면 회의가 25분씩 붙잡히므로, 첫 기회만 준다. */
  function meetWaitSeats(m, n) {
    if (Number(n) <= 1) return MEET_JOIN_SEATS.slice();
    return MEET_JOIN_SEATS.filter(function (s) { return meetSeatJoined(m, s); });
  }
  function meetWaitMs(n) { return Number(n) <= 1 ? MEET_FIRST_WAIT_MS : MEET_WAIT_MS; }
  function meetPendingSeats(m, n) {
    const items = meetRoundItems(m, n);
    return meetWaitSeats(m, n).filter(function (s) { return !opText(items[s]); });
  }
  function meetJoinedAll(m, n) { return meetPendingSeats(m, n).length === 0; }
  function meetWaitLeftText(m) {
    const left = Math.max(0, Number(m && m.waitUntil ? m.waitUntil : 0) - nowMs());
    if (left <= 0) return '기다린 시간이 다 되었사옵니다 — 곧 다음 라운드로 넘어갑니다';
    const sec = Math.ceil(left / 1000);
    const mm = Math.floor(sec / 60);
    const ss = sec % 60;
    return '남은 시간 ' + (mm ? mm + '분 ' : '') + (ss < 10 ? '0' : '') + ss + '초';
  }
  function meetWaitWho(m, n) {
    return meetPendingSeats(m, n).map(seatName).join(' · ');
  }

  let meetBusy = false;
  let meetStop = false;
  let curMeetId = null;
  let meetDraft = null;
  let stubMeet = null;

  function findMeeting(id) {
    return state.meetings[id] || (stubMeet && stubMeet.id === id ? stubMeet : null);
  }
  /* 화면 가운데 펼쳐 보이는 회의 — 예시 회의가 있으면 그것, 없으면 가장 최근에 연 회의 */
  function curMeeting() {
    if (stubMeet) return stubMeet;
    return (curMeetId && state.meetings[curMeetId]) || null;
  }

  /* 전하가 회의 도중에 보태신 말씀 — 글마다 {id, round, text, ts} 로 쌓인다.
     옛 기록이 배열로 와도, 실시간 DB 가 객체로 돌려줘도 같은 모양으로 읽는다. */
  function meetKingNotes(m) {
    const raw = m && m.kingNotes;
    if (!raw || typeof raw !== 'object') return [];
    const arr = Array.isArray(raw) ? raw.slice() : Object.keys(raw).map(function (k) {
      const v = raw[k];
      return (v && typeof v === 'object') ? Object.assign({ id: v.id || k }, v) : null;
    });
    return arr.filter(function (n) {
      return n && String(n.text || '').trim() !== '';
    }).sort(function (a, b) { return (Number(a.ts) || 0) - (Number(b.ts) || 0); });
  }
  /* 회의록·프롬프트 맨 앞에 놓는 전하의 말씀 — 다른 어떤 발언보다 먼저 읽게 한다 */
  function meetKingBrief(m) {
    const notes = meetKingNotes(m);
    if (!notes.length) return '';
    return '[전하의 중간 말씀 — 회의 도중에 보태신 뜻이다. 아래 발언보다 먼저 읽고, 어긋나면 이 뜻을 따른다]\n' +
      notes.map(function (n, i) {
        return (i + 1) + '. (' + (Number(n.round) || 1) + '라운드 무렵) ' + String(n.text).replace(/\s+/g, ' ').trim();
      }).join('\n') + '\n\n';
  }

  /* 지금까지의 회의 내용을 한 편의 회의록으로 만든다(라운드·발언자 순서 유지) */
  function meetTranscript(m) {
    let out = meetKingBrief(m);
    out += '[1라운드 · 입장 발표]\n';
    MEET_SEAT_ORDER.forEach(function (s) {
      const t = opText(m.opinions && m.opinions[s]);
      if (t) out += seatName(s) + ': ' + t + '\n';
    });
    out += '\n';
    meetRounds(m).forEach(function (r) {
      out += '[' + r.n + '라운드 · ' + meetRoundTitle(r.n) + ']' + (r.steer ? ' — 전하의 말씀: ' + r.steer : '') + '\n';
      MEET_SEAT_ORDER.forEach(function (s) {
        const t = opText(r.items && r.items[s]);
        if (t) out += seatName(s) + ': ' + t + '\n';
      });
      out += '\n';
    });
    return out;
  }

  function meetDebateSys(m, seat, n) {
    const mates = meetMateSeats(m, seat);
    return MEET_SYS[seat] +
      '\n\n지금은 집현전 토론의 ' + n + '라운드(' + meetRoundTitle(n) + ')입니다. ' +
      (mates.length
        ? '혼자 발표하는 자리가 아니라 동료 신하와 의견을 주고받는 자리이니, '
        : '이번 회의에는 너 한 사람만 열었으니, ') +
      meetRoundRule(seat, n, mates) +
      ' 반드시 2~4줄로 짧게 아뢰고, 더 할 말이 없으면 억지로 늘리지 마시오.' +
      (meetKingNotes(m).length
        ? '\n\n전하께서 회의 도중에 보태신 말씀이 회의록 첫머리에 있다 — 그것이 이 회의의 최우선 지시이니 동료 발언보다 먼저 따르고, 이번 발언에서 어떻게 반영했는지 한 줄로 밝히시오.'
        : '');
  }

  function meetDebateBody(m, seat, n, steer) {
    /* 전하께서 방금 보태신 말씀도 이번 라운드가 읽도록, 저장된 회의를 다시 잡는다 */
    const live = (m && m.id && state.meetings[m.id]) || m;
    const mates = meetMateSeats(live, seat);
    return '[전하의 안건]\n' + live.query + '\n\n' +
      meetTranscript(live) +
      (meetKingNotes(live).length ? '[전하의 말씀 준수] 위 [전하의 중간 말씀]을 이번 라운드에서 반드시 짚어 반영하라 — 아직 다루지 않은 뜻이 있으면 그것부터 다루시오.\n\n' : '') +
      (steer ? '[전하의 이번 말씀 — 이 점을 중심으로 파고들라 하셨다]\n' + steer + '\n\n' : '') +
      '[이번 ' + n + '라운드 · ' + meetRoundTitle(n) + ']\n' +
      '동료: ' + (mates.length ? mates.map(seatName).join(' · ') : '(없음 — 네 앞선 발언을 스스로 비판하라)') + '\n' +
      meetRoundRule(seat, n, mates) + ' 2~4줄로 아뢰시오.';
  }

  function meetingList() {
    return Object.keys(state.meetings).map(function (k) { return state.meetings[k]; })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }

  function splitFinal(text) {
    const raw = String(text || '').trim();
    const ai = raw.indexOf('[추천 실행안]');
    const si = raw.indexOf('[요약]');
    let summary = '', action = '';
    if (ai >= 0 && si >= 0) {
      if (si < ai) { summary = raw.slice(si + 4, ai); action = raw.slice(ai + 8); }
      else { action = raw.slice(ai + 8, si); summary = raw.slice(si + 4); }
    } else if (ai >= 0) { summary = raw.slice(0, ai); action = raw.slice(ai + 8); }
    else if (si >= 0) { summary = raw.slice(si + 4); }
    else summary = raw;
    summary = summary.replace(/\[요약\]/g, '').replace(/^[\s:：]+/, '').trim();
    action = action.replace(/^[\s:：]+/, '').trim();
    return { summary: summary || '(요약 없음)', action: action };
  }

  async function askOpinion(id, seat, query) {
    const s = AI_SEATS[seat];
    /* 실시간 갱신으로 회의 칸이 통째로 갈렸을 수 있으니, 저장할 때마다 지금 회의를 다시 잡는다 */
    const save = function (op) {
      const m = state.meetings[id] || meetDraft;
      if (!m) return;
      if (!m.opinions) m.opinions = {};
      m.opinions[seat] = op;
      Store.setMeeting(id, { opinions: m.opinions });
    };
    save({ state: 'typing', text: '' });
    renderMeeting();
    const userText = '전하의 안건: ' + query + '\n\n영의정 소신이 실행을 맡습니다. 너의 관점에서 의견을 올리시오.';
    try {
      const text = await callAI([{ role: 'user', content: userText }], seat, { sys: MEET_SYS[seat], maxTokens: 500 });
      save({ state: 'done', text: text, name: s.name });
      Stage.sayTo(seat, '의견 올렸사옵니다', 3200);
    } catch (err) {
      save({ state: 'error', text: (err && err.message) ? err.message : '응답을 받지 못했습니다' });
    }
    renderMeeting();
  }

  async function synthesize(id, query) {
    const m = state.meetings[id] || meetDraft;
    if (!m) return;
    /* 대표는 1초 즉답을 맡는 제미나이 — 없으면 클로드, 그것도 없으면 Muze.
       대표가 막혀도(폐기된 모델·한도·열쇠) 키가 있는 다른 신하가 대신 최종 의견을 끝까지 낸다. */
    const primary = hasKey('gemini') ? 'gemini' : (hasKey('claude') ? 'claude' : 'muze');
    const order = [primary].concat(AI_ORDER.filter(function (s) { return s !== primary && hasKey(s); }));
    const body =
      '[전하의 안건]\n' + (query || m.query) + '\n\n' +
      meetTranscript(m) +
      (meetKingNotes(m).length ? '[전하의 중간 말씀]이 회의록 첫머리에 있다 — 결론은 그 뜻을 우선해 정리하고, 요약 첫머리에 어떻게 반영했는지 한 줄로 밝히시오.\n\n' : '') +
      '[영의정 소신] 전하 곁에서 실제 실행·보고를 맡습니다.' +
      (meetStop && meetRoundCount(m) < MEET_MAX_ROUNDS ? '\n(전하께서 중간에 결론을 지으라 하셨으니, 지금까지의 토론만으로 결론을 내시오.)' : '');
    const tried = [];
    let finalOp = null;
    for (let i = 0; i < order.length; i++) {
      const seat = order[i];
      if (i > 0) { try { console.info('[meeting] 최종 통합 의견 — ' + seatName(order[0]) + ' 대신 ' + seatName(seat) + '가 정리'); } catch (e) { /* 무시 */ } }
      m.final = { state: 'typing', by: seat, summary: '', action: '', tried: tried.slice() };
      Store.setMeeting(id, { final: m.final });
      try { renderMeeting(); } catch (e) { /* 무시 */ }
      try {
        const text = await callAI([{ role: 'user', content: body }], seat, { sys: MEET_FINAL_SYS, maxTokens: 700 });
        /* 빈 응답은 통합 의견이 아니다 — 다음 신하에게 넘긴다 */
        if (!text || text === '(빈 응답)') throw new Error('빈 응답을 받았사옵니다');
        const parts = splitFinal(text);
        finalOp = { state: 'done', by: seat, summary: parts.summary, action: parts.action, text: text };
        if (i > 0) finalOp.fallbackFrom = order[0];
        try { Stage.sayTo(seat, i > 0 ? '대신 통합 의견 올렸사옵니다' : '통합 의견 올렸사옵니다', 3600); } catch (e) { /* 무시 */ }
        break;
      } catch (err) {
        tried.push({ seat: seat, msg: (err && err.message) ? err.message : '응답을 받지 못했습니다' });
        finalOp = {
          state: 'error', by: seat, summary: '', action: '', tried: tried.slice(),
          text: tried.map(function (t) { return seatName(t.seat) + ' — ' + t.msg; }).join(' / ') || '통합 의견을 정리하지 못했습니다'
        };
        try { console.warn('[meeting] ' + seatName(seat) + ' 통합 의견 실패 — 다음 신하로 넘어간다: ' + tried[tried.length - 1].msg); } catch (e) { /* 무시 */ }
      }
    }
    /* 어떤 경우에도 회의를 끝맺어 카드가 ‘정리 중’에 갇히지 않게 한다 */
    if (!finalOp) finalOp = { state: 'error', by: primary, summary: '', action: '', text: '통합 의견을 정리하지 못했습니다' };
    m.final = finalOp;
    Store.setMeeting(id, { final: m.final, status: 'done', waitingRound: null, waitUntil: null });
    try { renderMeeting(); } catch (e) { console.error(e); }
  }

  /* 한 라운드 — 키가 있는 신하가 차례로 발언해, 앞 사람 말을 듣고 받아친다 */
  async function meetOneRound(m, n, steer) {
    /* 실시간 갱신으로 회의 칸이 통째로 갈렸을 수 있으니, 지금 저장된 회의를 다시 잡는다 */
    m = (m && m.id && state.meetings[m.id]) || m;
    if (!m) return null;
    const ready = AI_ORDER.filter(hasKey);
    const round = { n: n, ts: nowMs(), steer: String(steer || ''), items: {} };
    m.rounds = meetRounds(m).concat([round]);
    Store.setMeeting(m.id, { rounds: m.rounds, status: 'open' });
    renderMeeting();
    for (let i = 0; i < ready.length; i++) {
      if (meetStop && i > 0) break;   /* 전하가 결론을 지으라 하시면 남은 발언은 접는다 */
      const seat = ready[i];
      round.items[seat] = { state: 'typing', text: '' };
      Store.setMeeting(m.id, { rounds: m.rounds });
      renderMeeting();
      try {
        const text = await callAI([{ role: 'user', content: meetDebateBody(m, seat, n, steer) }], seat, {
          sys: meetDebateSys(m, seat, n), maxTokens: 320
        });
        round.items[seat] = { state: 'done', text: text, name: seatName(seat) };
        Stage.sayTo(seat, n + '라운드 의견 올렸사옵니다', 2600);
      } catch (err) {
        round.items[seat] = { state: 'error', text: (err && err.message) ? err.message : '응답을 받지 못했습니다' };
      }
      Store.setMeeting(m.id, { rounds: m.rounds });
      renderMeeting();
    }
    return round;
  }

  /* 한 라운드를 마친 뒤 소신·도승지가 합류하기를 기다렸다가 다음 라운드로 넘어간다.
     둘 다 왔거나, 기다릴 시간(1라운드 7분·이후 5분)이 다 되었거나, 전하가 [바로 다음 라운드 진행]을 누르면 넘어간다.
     돌려주는 값: 이 라운드에 둘 다 합류했으면 true */
  let meetWaitClock = null;
  async function meetAwaitJoin(id, n) {
    let m = state.meetings[id];
    if (!m || m.stub) return false;
    if (meetJoinedAll(m, n)) return true;
    /* 화면을 다시 열어 이어받은 경우에는 원래 기다리던 마감을 그대로 쓴다 */
    const prev = Number(m.waitUntil) || 0;
    const until = (prev > nowMs() && Number(m.waitingRound) === Number(n)) ? prev : nowMs() + meetWaitMs(n);
    m.waitingRound = n;
    m.waitUntil = until;
    Store.setMeeting(id, {
      waitingRound: n, waitUntil: until, status: 'open',
      driver: MEET_HOST, driverTs: nowMs()
    });
    meetWaitClockStart();
    try { renderMeeting(); } catch (e) { /* 무시 */ }
    let beat = nowMs();
    while (true) {
      m = state.meetings[id];
      if (!m) return false;
      if (meetJoinedAll(m, n)) break;   /* 영의정 소신 · 도승지 요 합류 */
      if (meetStop) break;              /* 전하께서 결론을 지으라 하심 */
      if (m.status === 'done' || (m.final && m.final.state === 'done')) break;  /* 다른 화면이 결론을 지음 */
      if (m.skipWait && Number(m.skipWait) === Number(n)) {
        Store.setMeeting(id, { skipWait: null });
        break;                          /* 전하께서 [지금 바로 진행]을 누르심 */
      }
      if (nowMs() >= Number(m.waitUntil || until)) break;   /* 기다린 시간이 다 됨 */
      if (nowMs() - beat > 15000) {
        beat = nowMs();
        Store.setMeeting(id, { driver: MEET_HOST, driverTs: nowMs() });
      }
      await sleep(1200);
    }
    const live = state.meetings[id];
    if (!live) return false;
    if (live.status === 'done' || (live.final && live.final.state === 'done')) {
      /* 다른 화면이 이미 결론을 지었으면 기다리던 자리만 걷어 내고 멈춘다 */
      meetWaitClockStop();
      try { renderMeeting(); } catch (e) { /* 무시 */ }
      return false;
    }
    const left = meetPendingSeats(live, n);
    const patch = { waitingRound: null, waitUntil: null };
    if (left.length && live) {
      /* 못 온 자리를 회의록에 남겨, 화면에서 ‘기다렸으나 못 왔다’가 보이게 한다 */
      const missed = Object.assign({}, live.missed || {});
      missed[n] = left;
      patch.missed = missed;
    }
    Store.setMeeting(id, patch);
    meetWaitClockStop();
    try { renderMeeting(); } catch (e) { /* 무시 */ }
    return left.length === 0;
  }

  /* 2~5라운드 — 한 라운드를 돌리고, 그 라운드에 소신·도승지가 합류하기를 기다린 뒤 다음으로 */
  async function meetContinueFrom(id, fromN, steer) {
    const start = Math.max(2, Number(fromN) || 2);
    for (let n = start; n <= MEET_MAX_ROUNDS; n++) {
      if (meetStop) return;
      const m = state.meetings[id];
      if (!m || m.status === 'done') return;
      Store.setMeeting(id, { driver: MEET_HOST, driverTs: nowMs() });
      await meetOneRound(m, n, n === start ? steer : '');
      if (meetStop) return;
      await meetAwaitJoin(id, n);
    }
  }

  /* 이 화면이 회의를 끌고 갈 수 있는지 — 다른 화면이 끌고 가고 있으면 양보한다 */
  async function meetClaim(id) {
    Store.setMeeting(id, { driver: MEET_HOST, driverTs: nowMs() });
    await sleep(600);
    const m = state.meetings[id];
    return !!m && m.driver === MEET_HOST;
  }
  function meetStale(m) {
    return !m || !m.driverTs || (nowMs() - Number(m.driverTs)) > MEET_DRIVER_STALE_MS;
  }
  /* 합류를 기다리다 화면이 닫힌 회의만 이어받는다 — 지난 회의를 함부로 다시 돌리지 않게 */
  function meetResumeTarget() {
    return meetingList().filter(function (m) {
      return m && !m.stub && m.status !== 'done' && m.waitingRound && meetStale(m);
    })[0] || null;
  }
  async function resumeMeeting(id) {
    const m0 = state.meetings[id];
    if (!m0 || m0.stub || meetBusy) return;
    if (!anyKey().length) return;
    meetBusy = true;
    meetStop = false;
    stubMeet = null;
    curMeetId = id;
    try {
      if (!(await meetClaim(id))) return;
      const n = Number(m0.waitingRound) || 0;
      toast(n ? '전하, ' + n + '라운드 합류 대기부터 이어 가겠사옵니다' : '멈춘 회의를 이어 가겠사옵니다');
      try { renderMeeting(); } catch (e) { /* 무시 */ }
      if (n) await meetAwaitJoin(id, n);
      const live = state.meetings[id];
      if (!live) return;
      const done = meetRoundCount(live);          /* 1 + 끝난 라운드 수 */
      if (done < MEET_MAX_ROUNDS) await meetContinueFrom(id, done + 1, '');
      await synthesize(id, live.query);
    } catch (err) {
      toast((err && err.message) ? err.message : '회의를 이어 가지 못했습니다');
    } finally {
      meetBusy = false;
      meetStop = false;
      try { renderMeeting(); } catch (e) { /* 무시 */ }
    }
  }
  let meetResumeTimer = null;
  function meetResumeWatch() {
    if (meetResumeTimer) return;
    meetResumeTimer = setInterval(function () {
      if (meetBusy || !anyKey().length) return;
      const m = meetResumeTarget();
      if (m) resumeMeeting(m.id);
    }, 6000);
  }
  function meetWaitClockStart() {
    if (meetWaitClock) return;
    meetWaitClock = setInterval(function () {
      const m = curMeeting();
      if (!m || !m.waitingRound) { meetWaitClockStop(); return; }
      const box = $('#meetWaitLeft');
      if (box) box.textContent = meetWaitLeftText(m);
    }, 1000);
  }
  function meetWaitClockStop() {
    if (meetWaitClock) { clearInterval(meetWaitClock); meetWaitClock = null; }
  }

  /* 한 바퀴 더 — 이미 마친 라운드 다음부터 새 라운드 하나를 더 돌리고 통합안을 다시 정리한다 */
  async function moreRound(id, steer) {
    const m = findMeeting(id);
    if (!m) return;
    if (m.stub) { toast('예시 회의입니다 — ⚙️ 설정 → AI 비서에 열쇠를 넣으면 실제로 토론합니다'); return; }
    if (meetBusy) { toast(meetStop ? '결론을 짓는 중이옵니다' : '지금 토론 중이옵니다 — 끝난 뒤에 이어가시오'); return; }
    if (!anyKey().length) { toast('AI 열쇠가 없어 토론할 수 없사옵니다 — ⚙️ 설정 → AI 비서'); return; }
    if (!AI_ORDER.some(function (s) { return opText((m.opinions || {})[s]); })) { toast('1라운드 발언이 없어 이어갈 수 없사옵니다'); return; }
    const doneN = meetRoundCount(m);
    if (doneN >= MEET_MAX_ROUNDS) { toast('이미 ' + MEET_MAX_ROUNDS + '라운드까지 마쳤사옵니다 — 최대 ' + MEET_MAX_ROUNDS + '라운드이옵니다'); return; }
    meetBusy = true; meetStop = false; meetDraft = m; curMeetId = id;
    try {
      await meetOneRound(m, doneN + 1, steer);
      if (!meetStop) await meetAwaitJoin(id, doneN + 1);
      await synthesize(id, m.query);
    } catch (err) {
      toast((err && err.message) ? err.message : '토론을 이어가지 못했습니다');
    } finally {
      meetBusy = false; meetStop = false;
      renderMeeting();
    }
  }

  /* 지금 결론 짓기 — 토론 중이면 지금 발언이 끝나는 대로, 아니면 곧바로 통합안을 낸다 */
  async function concludeNow(id) {
    const m = findMeeting(id);
    if (!m) return;
    if (m.stub) { toast('예시 회의입니다 — ⚙️ 설정 → AI 비서에 열쇠를 넣으면 실제 결론이 올라옵니다'); return; }
    if (meetBusy) { meetStop = true; toast('이번 발언이 끝나는 대로 결론을 짓겠사옵니다'); return; }
    if (!anyKey().length) { toast('AI 열쇠가 없어 결론을 지을 수 없사옵니다 — ⚙️ 설정 → AI 비서'); return; }
    meetBusy = true; meetStop = false; meetDraft = m; curMeetId = id;
    try {
      await synthesize(id, m.query);
    } catch (err) {
      toast((err && err.message) ? err.message : '결론을 짓지 못했습니다');
    } finally {
      meetBusy = false; meetStop = false;
      renderMeeting();
    }
  }

  /* 전하의 의견 보태기 — 대기·토론 어느 때든 회의록에 바로 올리고 실시간 DB에도 쓴다.
     지금 대기 중이 아니면 그 말씀을 안고 곧바로 다음 라운드를 돌린다. */
  function addKingNote(id, text) {
    const m = state.meetings[id] || meetDraft;
    const t = String(text || '').trim();
    if (!m || !t) return null;
    const notes = {};
    meetKingNotes(m).forEach(function (n) { notes[n.id] = n; });
    const note = { id: 'k' + uid(), round: meetRoundCount(m), text: t, ts: nowMs() };
    notes[note.id] = note;
    m.kingNotes = notes;
    Store.setMeeting(id, { kingNotes: notes });
    return note;
  }
  function submitKingNote(id, text) {
    const m = findMeeting(id);
    if (!m) return;
    const t = String(text || '').trim();
    if (!t) { toast('전하, 보태실 말씀을 먼저 적어 주시오'); return; }
    if (m.stub) { toast('예시 회의이옵니다 — ⚙️ 설정 → AI 비서에 열쇠를 넣고 새로 소집하시오'); return; }
    if (m.status === 'done' || (m.final && m.final.state === 'done')) { toast('이미 결론이 난 회의이옵니다 — 새 안건으로 소집하시오'); return; }
    if (!addKingNote(id, t)) return;
    const live = state.meetings[id] || m;
    try { renderMeeting(); } catch (e) { /* 무시 */ }
    if (meetBusy) {
      toast('👑 전하의 말씀을 회의록에 올렸사옵니다 — 이번 발언이 끝나는 대로 다음 라운드가 이 말씀을 보고 답하옵니다');
      return;
    }
    if (live.waitingRound) {
      toast('👑 전하의 말씀을 회의록에 올렸사옵니다 — 합류하는 신하와 다음 라운드가 이 말씀을 보고 답하옵니다');
      return;
    }
    if (!anyKey().length) { toast('👑 전하의 말씀을 회의록에 올렸사옵니다'); return; }
    if (meetRoundCount(live) >= MEET_MAX_ROUNDS) {
      toast('5라운드까지 마쳤사옵니다 — 말씀은 회의록에 남겼고, 결론에 반영하겠사옵니다');
      return;
    }
    toast('👑 전하의 말씀을 안고 다음 라운드를 돌리겠사옵니다');
    moreRound(id, '');
  }

  async function runMeeting(query) {
    const q = String(query || '').trim();
    if (!q) return;
    if (meetBusy) { toast('앞선 회의가 아직 진행 중이옵니다'); return; }
    const ready = anyKey();
    /* ?demo=1 — 열쇠가 있어도 예시 회의(5라운드)의 모습을 보여 준다 */
    const demo = /[?&]demo=1/.test(location.search);
    if (!ready.length || demo) {
      const ex = function (g, c, z, s, d) {
        const out = {
          gemini: { state: 'done', text: g, name: AI_SEATS.gemini.name },
          claude: { state: 'done', text: c, name: AI_SEATS.claude.name },
          muze: { state: 'done', text: z, name: AI_SEATS.muze.name }
        };
        if (s) out.sosin = { state: 'done', text: s, name: MEET_SEATS.sosin.name };
        if (d) out.doseungji = { state: 'done', text: d, name: MEET_SEATS.doseungji.name };
        return out;
      };
      stubMeet = {
        id: 'stub', ts: nowMs(), query: q, status: 'done', stub: true,
        opinions: ex(
          '예시 — 상담 카드 양식을 세 칸(고객·증상·수술명)으로 줄여 오늘 바로 쓰게 하고, 엑셀 붙여넣기 한 번으로 입력되면 반나절이면 정리가 끝나옵니다.',
          '예시 — 먼저 12월 상담 건을 재방문·신규로 나눠 우선순위를 정하시고, 카드에 동의·고지 이력을 함께 남겨 나중 분쟁을 막는 구조가 좋겠습니다.',
          '예시 — 카드 이름은 ‘상담 카드’보다 ‘고객 한눈 카드’가 알아보기 쉽고, 첫 줄에 고객 이름을 크게 두면 현장에서 바로 읽힙니다.',
          '예시 — 세 대감 초안을 받아 실행은 제가 맡겠사옵니다. 오늘은 카드 세 칸과 엑셀 입력만 정하고, 문구 손질은 내일로 미루면 상담 현장이 흔들리지 않겠사옵니다.',
          '예시 — 실무로 보면 카드가 셋을 넘으면 현장에서 안 씁니다. 입력은 엑셀 한 줄, 확인은 하루 한 번이면 충분하옵니다.'
        ),
        rounds: [
          {
            n: 2, ts: nowMs(), steer: '',
            items: ex(
              '예시 — 좌의정 대감의 이력 보존은 옳으나, 칸을 다 늘리면 현장에서 다시 손으로 적게 되옵니다. 보이는 칸만 셋으로 줄이자는 말씀이옵니다.',
              '예시 — 우의정 대감의 즉시 실행안은 좋으나, 이력 없이 정리하면 분쟁 때 근거가 사라지옵니다. 이력은 접어 두되 남겨야 하옵니다.',
              '예시 — 두 대감 말씀을 합치면 ‘세 칸만 보이게, 이력은 접어서’가 되옵니다. 문구도 세 줄로 줄이면 현장에서 읽히옵니다.',
              '예시 — 우의정 대감의 반나절 일정에 따르되, 엑셀 입력이 막히면 하루가 밀리옵니다. 제가 오늘 저녁 입력을 한 번 거들겠사옵니다.',
              '예시 — 좌의정 대감 지적대로 이력은 접어 두되, 접힌 칸 이름은 ‘동의·고지’로 분명히 하여 새 직원이 놓치지 않게 하옵니다.'
            )
          },
          {
            n: 3, ts: nowMs(), steer: '',
            items: ex(
              '예시 — 접어 두는 선에서 저도 물러서겠사옵니다. 다만 입력은 엑셀 한 줄 붙여넣기로 끝나야 반나절이 하루로 늘지 않습니다.',
              '예시 — 대제학 대감의 세 줄 문구에 따르겠사옵니다. 이력은 ‘동의·고지’ 두 항목만 접힌 칸에 남기는 것으로 절충하지요.',
              '예시 — 절충안이라면 제가 첫 화면 문구와 칸 이름을 세 줄 안에서 다듬어 올리겠사옵니다.',
              '예시 — 세 대감이 절충한 선에서 제가 입력을 거들어 마감을 맞추겠사옵니다. 남는 위험은 제가 보고에 적어 올리옵니다.'
            )
          },
          {
            n: 4, ts: nowMs(), steer: '',
            items: ex(
              '예시 — 실행은 이렇게 — 오늘 카드 양식 세 칸으로 줄이고, 내일 12월 건을 엑셀로 한 번에 옮깁니다.',
              '예시 — 위험은 하나이옵니다. 이력 칸을 접은 탓에 새 직원이 고지 이력을 놓칠 수 있으니, 접힌 칸 제목을 ‘동의·고지’로 분명히 쓰십시오.',
              '예시 — 칸 이름과 안내 문구는 제가 세 줄로 정리해 오늘 중으로 올리겠사옵니다.',
              '예시 — 실행은 이렇게 — 오늘 제가 카드 세 칸 양식을 정하고, 내일 오전에 12월 건 입력을 마치겠사옵니다.',
              '예시 — 제가 내일 오전까지 입력을 끝내고, 오후에 누락이 없는지 한 번 훑어 올리겠사옵니다.'
            )
          },
          {
            n: 5, ts: nowMs(), steer: '',
            items: ex(
              '예시 — 세 칸·엑셀 입력·오늘 착수로 좁혔사옵니다. 좌의정 대감 지적대로 이력은 접어서 남기지요.',
              '예시 — 위험까지 적어 두었으니 이대로 진행함이 좋겠사옵니다. 좌의정으로서 이견 없사옵니다.',
              '예시 — 문구는 제가 맡겠사옵니다. 세 대감 뜻이 모아졌으니 전하께 올릴 결론을 정리하겠사옵니다.',
              '예시 — 세 대감 뜻대로 오늘 착수, 내일 마감으로 정하겠사옵니다. 모자란 부분은 제가 뒤에서 메우옵니다.'
            )
          }
        ],
        missing: [],
        final: {
          state: 'done', by: 'gemini',
          summary: '예시 — 다섯 라운드 만에 ‘보이는 칸은 셋, 이력은 접어서 보존, 입력은 엑셀 한 번, 오늘 착수’로 의견이 모아졌습니다. 영의정 소신이 오늘 양식을 줄이고 내일 12월 건을 옮기면 되옵니다.',
          action: '1. 상담 카드를 세 칸(고객·증상·수술명)으로 줄이고 이력은 ‘동의·고지’ 접힌 칸에 남긴다.\n2. 오늘 12월 상담 건을 엑셀 붙여넣기 한 번으로 옮긴다.\n3. 칸 이름·안내 문구는 세 줄로 다듬어 당일 올린다.'
        }
      };
      renderMeeting();
      toast('AI 열쇠가 없어 예시 회의(5라운드)를 보여 드립니다 — ⚙️ 설정 → AI 비서');
      return;
    }
    meetBusy = true;
    meetStop = false;
    stubMeet = null;
    const id = uid();
    meetDraft = {
      id: id, ts: nowMs(), query: q, status: 'open', opinions: {}, rounds: [],
      final: null, missing: AI_ORDER.filter(function (s) { return !hasKey(s); }),
      waitingRound: null, waitUntil: null, driver: MEET_HOST, driverTs: nowMs()
    };
    curMeetId = id;
    Store.addMeeting(meetDraft);
    meetDraft = state.meetings[id] || meetDraft;
    Stage.command(null, '집현전에 회의를 소집하노라!', 2600);
    renderMeeting();
    try {
      /* 1라운드 입장 발표 — 열쇠가 있는 정승들이 각자 첫 의견을 올린다 */
      await Promise.all(ready.map(function (seat) { return askOpinion(id, seat, q); }));
      /* 영의정 소신·도승지 요가 자기 자리에서 1라운드 의견을 올릴 때까지 기다린다 (최대 7분) */
      await meetAwaitJoin(id, 1);
      /* 2~5라운드 — 라운드마다 두 신하의 합류를 기다렸다가 다음 라운드로 */
      await meetContinueFrom(id, 2, '');
      await synthesize(id, q);
      if (meetStop) toast('전하의 말씀대로 결론을 먼저 지었사옵니다');
    } catch (err) {
      toast((err && err.message) ? err.message : '회의를 마치지 못했습니다');
    } finally {
      meetBusy = false;
      meetStop = false;
      renderMeeting();
    }
  }

  function opBlock(seat, op, missing, waitText) {
    const s = MEET_SEATS[seat] || AI_SEATS[seat];
    const role = roleOf(seat);
    let body;
    if (missing) body = '<div class="op-body dim">열쇠가 없어 이번 회의에는 참석하지 못했사옵니다 — ⚙️ 설정 → AI 비서</div>';
    else if (!op) body = '<div class="op-body dim">' + esc(waitText || '아직 의견이 없습니다.') + '</div>';
    else if (op.state === 'typing') body = '<div class="op-body typing"><i></i><i></i><i></i></div>';
    else if (op.state === 'error') body = '<div class="op-body err">' + esc(op.text) + '</div>';
    else body = '<div class="op-body">' + esc(op.text) + '</div>';
    return '<div class="op ' + seat + '"><div class="op-head"><i class="op-mark">' + esc(s.mark) + '</i>' + esc(s.name) + '<small>' + role + '</small></div>' + body + '</div>';
  }

  /* 1라운드 — 영의정 소신이 맨 앞, 도승지 요가 맨 끝. 열쇠로 부르는 세 자리와 달리
     이 둘은 각자의 자리에서 합류하므로, 아직 발언이 없으면 '합류 대기'로 자리를 보인다. */
  function meetOpinionGrid(m) {
    const missing = m.missing || [];
    const waiting = !m.stub && m.status !== 'done';
    return MEET_SEAT_ORDER.map(function (seat) {
      const op = m.opinions && m.opinions[seat];
      const isAI = AI_ORDER.indexOf(seat) >= 0;
      if (!isAI && !op && !waiting) return '';
      return opBlock(seat, op, isAI && missing.indexOf(seat) >= 0, isAI ? '' : MEET_SEATS[seat].wait);
    }).join('');
  }

  /* 지금 어느 라운드에서 누구의 합류를 기다리는지 — 카드 맨 위에 한눈에 보이게 */
  function meetWaitHtml(m) {
    if (!m || !m.waitingRound || m.stub) return '';
    const n = Number(m.waitingRound);
    const who = meetWaitWho(m, n);
    if (!who) return '';
    return '<div class="meet-wait">' +
      '<div class="mw-head">⏳ ' + n + '라운드 · ' + esc(who) + ' 합류 대기 중</div>' +
      '<p class="mw-body">' + esc(who) + '의 자리에서 의견을 올리면 그 말까지 읽고 곧바로 ' +
      (n < MEET_MAX_ROUNDS ? (n + 1) + '라운드로' : '최종 통합 의견으로') + ' 넘어가옵니다. ' +
      '<span id="meetWaitLeft">' + esc(meetWaitLeftText(m)) + '</span></p>' +
      '<button class="btn btn-mini" type="button" data-action="meet-skip" data-meet="' + esc(m.id) + '" data-round="' + n + '">⏭ 지금 바로 다음 라운드 진행</button>' +
      '</div>';
  }
  /* 👑 전하 의견 보태기 — 회의가 열려 있는 동안 언제든(합류 대기 중에도) 말씀을 남기는 칸.
     보태신 말씀은 카드로 쌓여 화면에 바로 보이고, 다음 라운드·최종 결론이 이 말씀을 먼저 읽는다. */
  function meetKingHtml(m, opts) {
    opts = opts || {};
    const notes = meetKingNotes(m);
    const open = !!(m && !m.stub && m.status === 'open' && !(m.final && m.final.state === 'done'));
    if (!notes.length && !open) return '';
    const list = notes.length ? '<ul class="mk-list">' + notes.map(function (n) {
      return '<li class="mk-note"><span class="mk-round">' + (Number(n.round) || 1) + '라운드</span>' +
        '<span class="mk-text">' + esc(n.text) + '</span>' +
        (n.ts ? '<span class="mk-time">' + timeOf(n.ts) + '</span>' : '') + '</li>';
    }).join('') + '</ul>' : '';
    const form = (open && !opts.compact)
      ? '<form class="mk-form" id="meetKingForm" data-meet="' + esc(m.id) + '" autocomplete="off">' +
        '<input id="meetKingInput" type="text" maxlength="300" aria-label="전하 의견 보태기"' +
        ' placeholder="회의 중간에 전하의 뜻이나 방향을 적으시오…">' +
        '<button class="btn btn-mini" type="submit">의견 반영</button>' +
        '</form>' : '';
    return '<div class="meet-king' + (open ? '' : ' done') + '">' +
      '<div class="mk-head">' + (open ? '👑 전하 의견 보태기' : '👑 전하의 말씀') +
      '<small>' + (open ? '회의 중 언제든 · 다음 라운드와 결론이 이 말씀을 먼저 읽사옵니다' : '이 회의에 남기신 말씀') + '</small></div>' +
      list + form + '</div>';
  }
  /* 기다렸으나 제때 오지 못한 자리 — 회의록에 남긴다 */
  function meetMissedNote(m, n) {
    const miss = m && m.missed && m.missed[n];
    if (!miss || !miss.length) return '';
    return '<p class="mr-missed">⏳ ' + n + '라운드에는 ' + esc(miss.map(seatName).join(' · ')) +
      '가 기다린 시간 안에 합류하지 못했사옵니다.</p>';
  }
  function waitTurnBlock(seat) {
    const s = MEET_SEATS[seat] || { name: seat, mark: '·' };
    return '<div class="turn ' + seat + ' waiting"><div class="turn-head"><i class="op-mark">' + esc(s.mark) + '</i>' + esc(s.name) +
      '<small>합류 대기</small></div><div class="turn-body dim">' + esc(s.name + '의 자리에서 의견을 올리면 여기에 실립니다.') + '</div></div>';
  }

  /* 5라운드를 다 마친 회의 — 더 토론할 수 없사오니 잠긴 입력칸·비활성 버튼을 걸어 두지 않고,
     지나간 안내와 다음에 할 일(홍문관 일감·상소문·지우기)만 깔끔하게 남긴다. */
  function meetClosedHtml(m, actions) {
    return '<div class="meet-more meet-closed">' +
      '<p class="mr-hint">' + MEET_MAX_ROUNDS + '라운드 토론을 마쳤사옵니다 — 새로 토론하려면 위에 새 안건으로 소집하시오.' +
      (anyKey().length < 2 ? ' 열쇠가 하나뿐이라 동료 대신 스스로 검토하는 방식으로 이어갔사옵니다.' : '') + '</p>' +
      (actions || '<div class="meet-actions"><button class="btn btn-mini btn-ghost" type="button" data-action="meet-del" data-meet="' + esc(m.id) + '">지우기</button></div>') +
      '</div>';
  }

  function meetMoreHtml(m, closedActions) {
    const n = meetRoundCount(m);
    if (m.stub) {
      return '<div class="meet-more"><p class="mr-hint">예시 회의입니다 — ⚙️ 설정 → AI 비서에 열쇠를 넣으면 열쇠가 있는 신하끼리 ' +
        MEET_MAX_ROUNDS + '라운드까지 실제로 토론하고, 중간에 전하께서 결론을 지으실 수도 있습니다.</p></div>';
    }
    if (m.waitingRound) {
      return '<div class="meet-more"><p class="mr-hint">⏳ ' + Number(m.waitingRound) + '라운드 · ' +
        esc(meetWaitWho(m, m.waitingRound)) + '의 합류를 기다리는 중이옵니다 — [지금 바로 다음 라운드 진행]을 누르시면 기다리지 않고 넘어가옵니다.</p>' +
        '<div class="mr-btns"><button class="btn btn-mini btn-ghost" type="button" data-action="meet-finish" data-meet="' + esc(m.id) + '">🧾 지금 결론 짓기</button></div></div>';
    }
    /* 라운드를 다 마쳤으면 이어갈 칸 자체가 없다 — 안내와 다음 일만 남긴다 */
    if (n >= MEET_MAX_ROUNDS) return meetClosedHtml(m, closedActions || '');
    return '<div class="meet-more">' +
      '<form class="mr-form" id="meetMoreForm" data-meet="' + esc(m.id) + '" autocomplete="off">' +
      '<input id="meetMoreInput" type="text" maxlength="300"' +
      ' placeholder="전하의 한 말씀 — 예) 비용 부분만 더 파고들어 보라">' +
      '<button class="btn btn-mini" type="submit">말씀 전하고 토론</button>' +
      '</form>' +
      '<div class="mr-btns">' +
      '<button class="btn btn-mini" type="button" data-action="meet-round" data-meet="' + esc(m.id) + '">🗣️ 한 바퀴 더 토론</button>' +
      '<button class="btn btn-mini btn-ghost" type="button" data-action="meet-finish" data-meet="' + esc(m.id) + '">🧾 지금 결론 짓기</button>' +
      '</div>' +
      '<p class="mr-hint">지금 ' + n + '라운드까지 마쳤사옵니다 · 최대 ' + MEET_MAX_ROUNDS + '라운드' +
      (anyKey().length < 2 ? ' · 열쇠가 하나뿐이라 동료 대신 스스로 검토하는 방식으로 이어가옵니다.' : '') + '</p>' +
      '</div>';
  }

  function turnBlock(seat, op, label) {
    const s = MEET_SEATS[seat] || AI_SEATS[seat];
    let body;
    if (op.state === 'typing') body = '<div class="turn-body typing"><i></i><i></i><i></i></div>';
    else if (op.state === 'error') body = '<div class="turn-body err">' + esc(op.text) + '</div>';
    else body = '<div class="turn-body">' + esc(op.text) + '</div>';
    return '<div class="turn ' + seat + '"><div class="turn-head"><i class="op-mark">' + esc(s.mark) + '</i>' + esc(s.name) +
      '<small>' + (op.state === 'typing' ? '발언 중' : (label || '반론·보완')) + '</small></div>' + body + '</div>';
  }

  function roundBlock(r, m) {
    const label = { 2: '반론', 3: '절충', 4: '쟁점', 5: '합의' }[r.n] || '토론';
    /* 정한 순서대로 — 발언이 온 자리는 그 발언, 지금 기다리는 자리는 비워 둔 자리로 보인다 */
    const pend = (m && !m.stub && Number(m.waitingRound) === Number(r.n)) ? meetPendingSeats(m, r.n) : [];
    const parts = [];
    MEET_SEAT_ORDER.forEach(function (seat) {
      const op = r.items && r.items[seat];
      if (op && (opText(op) !== '' || op.state !== 'done')) { parts.push(turnBlock(seat, op, label)); return; }
      if (pend.indexOf(seat) >= 0) parts.push(waitTurnBlock(seat));
    });
    const turns = parts.join('');
    return '<section class="mr"><div class="mr-head"><span class="mr-n">' + r.n + '라운드</span>' +
      '<span class="mr-t">' + esc(meetRoundTitle(r.n)) + '</span>' +
      (r.ts ? '<span class="mr-time">' + timeOf(r.ts) + '</span>' : '') + '</div>' +
      (r.steer ? '<p class="mr-steer">殿 전하의 말씀 · ' + esc(r.steer) + '</p>' : '') +
      (turns ? '<div class="mr-turns">' + turns + '</div>' : '<p class="empty small">발언이 없습니다.</p>') +
      meetMissedNote(m, r.n) +
      '</section>';
  }

  function meetCard(m, opts) {
    opts = opts || {};
    const fin = m.final;
    const list = meetRounds(m);
    const n = meetRoundCount(m);
    let finalHtml = '';
    if (!fin) finalHtml = '<div class="meet-final pending"><div class="op-head">📜 최종 통합 의견</div><div class="op-body dim">' + MEET_MAX_ROUNDS + '라운드 토론을 마치면 의견을 모아 정리하옵니다…</div></div>';
    else if (fin.state === 'typing') finalHtml = '<div class="meet-final"><div class="op-head">📜 최종 통합 의견 · 정리 중</div><div class="op-body typing"><i></i><i></i><i></i></div></div>';
    else if (fin.state === 'error') finalHtml = '<div class="meet-final err"><div class="op-head">📜 최종 통합 의견 · 실패</div><div class="op-body">' + esc(fin.text) + '</div></div>';
    else {
      const by = fin.by ? (MEET_SEATS[fin.by] ? MEET_SEATS[fin.by].name : String(fin.by)) : '정승';
      /* 대표 신하가 막혀 다른 신하가 대신 정리했으면 그 사실을 작게 밝힌다 */
      const alt = (fin.fallbackFrom && fin.fallbackFrom !== fin.by)
        ? ' (' + esc(MEET_SEATS[fin.fallbackFrom] ? MEET_SEATS[fin.fallbackFrom].name : String(fin.fallbackFrom)) + ' 대신)'
        : '';
      finalHtml = '<div class="meet-final"><div class="op-head">📜 최종 통합 의견 <small>' +
        (fin.by === 'sosin' ? '영의정 소신 정리' : esc(by) + ' 정리 · 영의정 소신 실행') + alt + '</small></div>' +
        '<div class="final-row"><b>요약</b><p>' + esc(fin.summary) + '</p></div>' +
        (fin.action ? '<div class="final-row"><b>추천 실행안</b><p>' + esc(fin.action) + '</p></div>' : '') +
        '</div>';
    }
    const actions = (!fin || fin.state !== 'done') ? '' :
      '<div class="meet-actions">' +
      '<button class="btn btn-mini" type="button" data-action="meet-board" data-meet="' + esc(m.id) + '">📋 홍문관 일감 추가</button>' +
      '<button class="btn btn-mini" type="button" data-action="meet-memo" data-meet="' + esc(m.id) + '">📜 상소문 저장</button>' +
      (opts.compact ? '' : '<button class="btn btn-mini btn-ghost" type="button" data-action="meet-del" data-meet="' + esc(m.id) + '">지우기</button>') +
      '</div>';
    const reopen = opts.compact ? '<button class="btn btn-mini btn-ghost" type="button" data-action="meet-open" data-meet="' + esc(m.id) + '">↩ 이 회의 이어 보기</button>' : '';
    const roundBlocks = list.map(function (r) { return roundBlock(r, m); }).join('');
    /* 5라운드를 마친 회의 — 이어갈 칸을 숨기고, 그 자리에 다음 일 버튼을 세운다 */
    const closed = !!opts.live && !m.stub && !m.waitingRound && n >= MEET_MAX_ROUNDS;
    const roundsHtml = !list.length ? '' : (opts.compact
      ? '<details class="mr-fold"><summary>2~' + n + '라운드 토론 ' + list.length + '바퀴 · 펼쳐 보기</summary>' + roundBlocks + '</details>'
      : roundBlocks);
    return '<article class="meet">' +
      '<header class="meet-head"><span class="meet-badge">안건</span><h4>' + esc(m.query) + '</h4>' +
      '<span class="meet-time">' + dateOf(m.ts) + ' ' + timeOf(m.ts) +
      (m.status === 'open' ? ' · 회의 중 ' + n + '/' + MEET_MAX_ROUNDS + '라운드' : '') + '</span></header>' +
      (m.stub ? '<p class="meet-note">⚙️ AI 열쇠가 없어 예시로 보이는 회의입니다. 열쇠를 넣으면 키 있는 신하끼리 5라운드 토론을 거쳐 통합안이 올라옵니다.</p>' : '') +
      meetWaitHtml(m) +
      meetKingHtml(m, opts) +
      '<div class="meet-sub">1라운드 · 입장 발표<small>각자 첫 의견 · 소신·도승지는 합류를 기다립니다</small></div>' +
      '<div class="meet-grid">' + meetOpinionGrid(m) + '</div>' + meetMissedNote(m, 1) + roundsHtml + finalHtml +
      (opts.live ? meetMoreHtml(m, closed ? actions : '') : '') + (closed ? '' : actions) + reopen + '</article>';
  }

  function renderMeeting() {
    /* 소집한 회의가 있으면 가장 최근 회의를 위에 펼쳐 이어서 토론할 수 있게 한다 */
    if (!stubMeet && (!curMeetId || !state.meetings[curMeetId])) {
      const first = meetingList()[0];
      curMeetId = first ? first.id : null;
    }
    const now = $('#meetNow');
    if (now) {
      /* 실시간 저장 때문에 자주 다시 그려지므로, 전하가 적던 한 말씀은 잃지 않게 옮겼다 붙인다 */
      const drafts = {};
      ['meetMoreInput', 'meetKingInput'].forEach(function (key) {
        const el = document.getElementById(key);
        if (el && (el.value || document.activeElement === el)) {
          drafts[key] = { v: el.value, f: document.activeElement === el, s: el.selectionStart };
        }
      });
      const m = curMeeting();
      now.innerHTML = m ? meetCard(m, { live: true }) : '<p class="empty small">아직 소집된 회의가 없습니다. 위에 안건을 적고 [회의 소집]을 누르시오.</p>';
      if (m && !m.stub && m.waitingRound) meetWaitClockStart();
      else meetWaitClockStop();
      if (m && !m.stub) {
        Object.keys(drafts).forEach(function (key) {
          const box = document.getElementById(key);
          if (!box) return;
          box.value = drafts[key].v;
          if (drafts[key].f) {
            try {
              box.focus();
              const p = drafts[key].s == null ? box.value.length : drafts[key].s;
              box.setSelectionRange(p, p);
            } catch (e) { /* 무시 */ }
          }
        });
      }
    }
    const list = $('#meetList');
    if (list) {
      const items = meetingList().filter(function (m) { return m.id !== curMeetId; }).slice(0, 8);
      list.innerHTML = items.length ? items.map(function (m) { return meetCard(m, { compact: true }); }).join('') : '<p class="empty small">지난 회의록이 없습니다.</p>';
    }
  }

  /* --- 이벤트 --- */
  function bindGlobal() {
    const tabs = $('#tabs');
    if (tabs) {
      tabs.addEventListener('click', function (e) {
        const room = e.target.closest('[data-room]');
        if (room) openRoom(room.getAttribute('data-room'));
      });
    }

    let resizeTimer = null;
    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(Stage.measure, 120);
    });
    if (window.ResizeObserver && $('#palace')) {
      let roTimer = null;
      const ro = new ResizeObserver(function () {
        if (roTimer) clearTimeout(roTimer);
        roTimer = setTimeout(Stage.measure, 60);
      });
      ro.observe($('#palace'));
    }

    $('#openSettings').addEventListener('click', openSettings);
    const sum = $('#stageSummary');
    if (sum) sum.addEventListener('click', function () { openRoom('library'); });
    $('#closeSettings').addEventListener('click', closeSettings);
    $('#settingsModal').addEventListener('click', function (e) {
      if (e.target === $('#settingsModal')) closeSettings();
    });
    bindInstall();
  }

  /* --- 홈 화면 설치(PWA) ---
     크롬·엣지의 beforeinstallprompt 를 붙잡아 두었다가 '📲 앱 설치'를 누를 때
     네이티브 설치창을 띄운다. 이미 홈 화면 앱(standalone)으로 돌고 있으면 단추는 숨긴다.
     피클 인앱 브라우저·사파리처럼 그 창을 띄울 수 없는 곳에서는 ⋮ → Chrome으로 열기
     · 홈 화면에 추가 순서를 모달로 안내한다. */
  let installEvt = null;
  function isStandalone() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true;
    } catch (e) { return false; }
  }
  function refreshInstallBtn() {
    const b = $('#appInstall');
    if (b) b.hidden = isStandalone();
  }
  function openInstallGuide() {
    const u = $('#installUrl');
    if (u) u.textContent = location.origin + location.pathname;
    const m = $('#installModal');
    if (!m) return;
    m.hidden = false;
    document.body.classList.add('modal-open');
  }
  function closeInstallGuide() {
    const m = $('#installModal');
    if (!m) return;
    m.hidden = true;
    if (!($('#settingsModal') && !$('#settingsModal').hidden)) document.body.classList.remove('modal-open');
  }
  function bindInstall() {
    refreshInstallBtn();
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();          /* 크롬 기본 배너 대신 전하가 누를 때 띄운다 */
      installEvt = e;
      refreshInstallBtn();
    });
    window.addEventListener('appinstalled', function () {
      installEvt = null;
      const b = $('#appInstall');
      if (b) b.hidden = true;
      closeInstallGuide();
      toast('홈 화면에 궁궐 문을 세우었사옵니다');
    });
    const b = $('#appInstall');
    if (b) b.addEventListener('click', async function () {
      if (isStandalone()) { b.hidden = true; return; }
      if (installEvt && installEvt.prompt) {
        const evt = installEvt;
        installEvt = null;
        try {
          evt.prompt();
          const res = await evt.userChoice;
          if (res && res.outcome === 'accepted') { b.hidden = true; return; }
          return;   /* 전하가 설치창을 닫으셨으면 더 권하지 않는다 */
        } catch (err) { /* 설치창을 못 띄우면 아래 안내로 */ }
      }
      openInstallGuide();
    });
    const c1 = $('#closeInstall');
    if (c1) c1.addEventListener('click', closeInstallGuide);
    const c2 = $('#installClose2');
    if (c2) c2.addEventListener('click', closeInstallGuide);
    const m = $('#installModal');
    if (m) m.addEventListener('click', function (e) { if (e.target === m) closeInstallGuide(); });
    const cp = $('#installCopy');
    if (cp) cp.addEventListener('click', function () {
      copyText(location.origin + location.pathname);
      toast('주소를 복사했사옵니다 — 크롬 주소창에 붙여 넣으시오');
    });
  }

  function openRoom(id) {
    if (!ROOM_MAP[id]) return;
    active = id;
    try { localStorage.setItem('josen.room.v1', id); } catch (e) { /* 무시 */ }
    renderTabs();
    renderPanelHead();
    $('#panelBody').innerHTML = template(id);
    if (id === 'groupchat') gcPinned = true;
    renderPanelData();
    renderStage();
    renderBadge();
    Stage.kingGoTo(id);
    const panel = $('#panel');
    if (panel && window.innerWidth < 760) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function bindPanel() {
    const body = $('#panelBody');

    body.addEventListener('click', function (e) {
      const t = e.target;
      if (t.id === 'aiToggle') {
        const on = t.getAttribute('aria-pressed') === 'true';
        t.setAttribute('aria-pressed', on ? 'false' : 'true');
        t.classList.toggle('on', !on);
        try { localStorage.setItem(AI_TOGGLE_KEY, on ? '0' : '1'); } catch (err) { /* 무시 */ }
        if (!on && !anyKey().length) {
          toast('⚙️ 설정 → AI 비서에 정승이나 대제학 Muze의 키를 넣으면 답합니다');
        }
        return;
      }
      /* 💬 단톡방 — 방 전환 · 참여 대상 토글 · 복사/내보내기/비우기 · 중단 */
      const gcChBtn = t.closest('[data-gc-ch]');
      if (gcChBtn) { setGcChannel(gcChBtn.getAttribute('data-gc-ch')); return; }
      const gcTChip = t.closest('[data-gc-t]');
      if (gcTChip) { if (!gcTChip.disabled) toggleGcTarget(gcTChip.getAttribute('data-gc-t')); return; }
      const gcTool = t.closest('[data-gc]');
      if (gcTool) {
        const ga = gcTool.getAttribute('data-gc');
        if (ga === 'copy') gcCopy();
        else if (ga === 'export') gcExport(gcChannel);
        else if (ga === 'clear') gcClear(gcChannel);
        else if (ga === 'brief') loadMorningBrief();
        else if (ga === 'brief-apply') applyBriefPaste();
        else if (ga === 'brief-cancel') { gcPasteOpen = false; renderGroupChat(); }
        else if (ga === 'roles-save') saveGcRoles();
        return;
      }
      if (t.id === 'gcStop') { stopGroupReply(); return; }
      if (t.id === 'gcDebate') { runGcDebate(); return; }
      const act = t.closest('[data-action]');
      if (act) {
        const a = act.getAttribute('data-action');
        if (a === 'status') {
          const id = act.getAttribute('data-pickle');
          const p = state.pickles[id];
          if (p) Store.setPickle(id, { status: p.status === 'working' ? 'idle' : 'working' });
          return;
        }
        if (a === 'cycle') {
          const id = act.getAttribute('data-item');
          const b = state.board[id];
          if (b) {
            const next = b.status === 'open' ? 'doing' : (b.status === 'doing' ? 'done' : 'open');
            changeBoardStatus(id, next);
          }
          return;
        }
        if (a === 'del-board') { Store.delBoard(act.getAttribute('data-item')); return; }
        if (a === 'del-memo') { Store.delMemo(act.getAttribute('data-item')); return; }
        if (a === 'aitoken') { aiAddress(act.getAttribute('data-pickle')); return; }
        if (a === 'meet-board') {
          const mid = act.getAttribute('data-meet');
          const m = state.meetings[mid] || (stubMeet && stubMeet.id === mid ? stubMeet : null);
          if (!m) return;
          Store.addBoard({ title: '📋 ' + clipText(m.query, 60), owner: 'sosin', status: 'open', source: 'jiphyeonjeon' });
          toast('홍문관 일감에 올렸습니다 — 영의정 소신에게 배정');
          return;
        }
        if (a === 'meet-memo') {
          const mid = act.getAttribute('data-meet');
          const m = state.meetings[mid] || (stubMeet && stubMeet.id === mid ? stubMeet : null);
          if (!m || !m.final) return;
          const body = '📜 집현전 회의록 · ' + m.query +
            '\n요약: ' + (m.final.summary || '') +
            (m.final.action ? '\n추천 실행안: ' + m.final.action : '');
          Store.addMemo(body);
          toast('상소문 보관함에 저장했습니다');
          return;
        }
        if (a === 'meet-round') {
          moreRound(act.getAttribute('data-meet'), '');
          return;
        }
        if (a === 'meet-finish') {
          concludeNow(act.getAttribute('data-meet'));
          return;
        }
        if (a === 'meet-skip') {
          /* 기다리지 않고 바로 다음 라운드로 — 이 화면이 끌고 가지 않으면 이어받아 진행한다 */
          const mid = act.getAttribute('data-meet');
          const rn = Number(act.getAttribute('data-round')) || 0;
          const mm = state.meetings[mid];
          if (!mm) return;
          Store.setMeeting(mid, { skipWait: rn });
          if (meetBusy) toast('기다리지 않고 바로 ' + (rn + 1 > MEET_MAX_ROUNDS ? '결론으로' : '다음 라운드로') + ' 넘기겠사옵니다');
          else if (anyKey().length) resumeMeeting(mid);
          else toast('전하의 말씀을 실시간 DB에 올렸사옵니다 — 회의를 끌고 가는 화면이 곧 넘길 것이옵니다');
          return;
        }
        if (a === 'meet-open') {
          const mid = act.getAttribute('data-meet');
          if (!state.meetings[mid]) return;
          stubMeet = null;
          curMeetId = mid;
          renderMeeting();
          const now = $('#meetNow');
          if (now && now.scrollIntoView) now.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        if (a === 'meet-del') {
          const mid = act.getAttribute('data-meet');
          if (stubMeet && stubMeet.id === mid) { stubMeet = null; renderMeeting(); return; }
          Store.delMeeting(mid);
          return;
        }
      }
    });

    body.addEventListener('change', function (e) {
      const t = e.target;
      if (t.hasAttribute && t.hasAttribute('data-move')) {
        Store.setPickle(t.getAttribute('data-move'), { home: t.value });
        return;
      }
      if (t.hasAttribute && t.hasAttribute('data-owner')) {
        const id = t.getAttribute('data-owner');
        if (state.board[id]) Store.setBoard(id, { owner: t.value });
        return;
      }
      if (t.hasAttribute && t.hasAttribute('data-name')) {
        const v = t.value.trim();
        if (v) Store.setPickle(t.getAttribute('data-name'), { name: v });
      }
    });

    body.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.hasAttribute && e.target.hasAttribute('data-name')) {
        e.target.blur();
        return;
      }
      /* 💬 단톡방 — Enter 전송 · Shift+Enter 줄바꿈.
         한글 조합 중 Enter(isComposing·229)는 글자 확정이므로 보내지 않는다. */
      if (e.target && e.target.id === 'gcInput' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        const input = $('#gcInput');
        const raw = input ? input.value.trim() : '';
        if (!raw) return;
        if (gcBusy) { toast('신하들이 답하는 중이옵니다 — ⏹ 중단을 누르거나 답이 끝나기를 기다리시오'); return; }
        input.value = '';
        gcAutoGrow();
        chatPinned = true;
        sendGroupMsg(raw);
      }
    });

    body.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'gcInput') gcAutoGrow();
      /* 업무분장 칸에 입력이 들어온 동안은 저장된 값으로 덮지 않는다 */
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-role')) {
        gcRolesEditDirty[e.target.getAttribute('data-role')] = true;
      }
    });

    body.addEventListener('submit', function (e) {
      const f = e.target;
      e.preventDefault();
      if (f.id === 'chatForm') {
        const input = $('#chatInput');
        const raw = input.value.trim();
        if (!raw) return;
        const aiOn = $('#aiToggle') && $('#aiToggle').getAttribute('aria-pressed') === 'true';
        input.value = '';
        chatPinned = true;
        sendChat(raw, aiOn);
        return;
      }
      if (f.id === 'orderForm') {
        const input = $('#orderInput');
        const v = input.value.trim();
        if (!v) return;
        Store.addBoard({ title: v, owner: 'sosin', status: 'open', source: 'throne' });
        input.value = '';
        Stage.order(v, 'sosin');
        answerOrder(v);
        renderDesk();
        return;
      }
      if (f.id === 'taskForm') {
        const title = $('#taskTitle');
        const owner = $('#taskOwner');
        const v = title.value.trim();
        if (!v) return;
        Store.addBoard({ title: v, owner: owner.value || 'sosin', status: 'open', source: 'library' });
        title.value = '';
        return;
      }
      if (f.id === 'memoForm') {
        const input = $('#memoInput');
        const v = input.value.trim();
        if (!v) return;
        Store.addMemo(v);
        input.value = '';
        return;
      }
      if (f.id === 'gcForm') {
        const input = $('#gcInput');
        const raw = input ? input.value.trim() : '';
        if (!raw) return;
        if (gcBusy) { toast('신하들이 답하는 중이옵니다 — ⏹ 중단을 누르거나 답이 끝나기를 기다리시오'); return; }
        input.value = '';
        gcAutoGrow();
        chatPinned = true;
        sendGroupMsg(raw);
        return;
      }
      if (f.id === 'meetForm') {
        const input = $('#meetInput');
        const v = input.value.trim();
        if (!v) return;
        input.value = '';
        runMeeting(v);
        return;
      }
      if (f.id === 'meetKingForm') {
        const mid = f.getAttribute('data-meet');
        const input = $('#meetKingInput');
        const v = input ? input.value.trim() : '';
        if (!v) { toast('전하, 보태실 말씀을 먼저 적어 주시오'); return; }
        if (input) input.value = '';
        submitKingNote(mid, v);
        return;
      }
      if (f.id === 'meetMoreForm') {
        const mid = f.getAttribute('data-meet');
        const input = $('#meetMoreInput');
        const v = input ? input.value.trim() : '';
        if (!v) { toast('전하, 한 말씀을 먼저 적어 주시오'); return; }
        if (input) input.value = '';
        moreRound(mid, v);
        return;
      }
    });

    body.addEventListener('scroll', function (e) {
      if (e.target && e.target.id === 'chatList') {
        const el = e.target;
        chatPinned = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }
      if (e.target && e.target.id === 'gcList') {
        const el = e.target;
        gcPinned = el.scrollHeight - el.scrollTop - el.clientHeight < 70;
      }
    }, true);
  }

  /* --- AI 주소 --- */
  function aiAddress(pickleId) {
    const p = state.pickles[pickleId];
    const t = state.tokens[pickleId];
    if (!p || !t) return;
    const c = Store.cfg();
    const base = new URL('ai.html', location.href);
    if (c.url) base.searchParams.set('db', c.url);
    /* 전하 로그인 토큰은 1시간이면 만료되므로 AI 주소에 담아 퍼뜨리지 않는다 */
    if (c.auth && !Auth.signedIn()) base.searchParams.set('auth', c.auth);
    base.searchParams.set('pickle', pickleId);
    base.searchParams.set('token', t.token);
    const url = base.toString();
    copyText(url).then(function () {
      toast(p.name + ' 전용 AI 주소를 복사했습니다');
    }).catch(function () {
      window.prompt('아래 주소를 복사하시오', url);
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        resolve();
      } catch (e) { reject(e); }
    });
  }

  /* --- 설정 --- */
  function renderSeatBadge(seat) {
    const b = $('#seatBadge_' + seat);
    if (!b) return;
    const on = hasKey(seat);
    b.textContent = on ? '열쇠 있음' : '열쇠 없음';
    b.className = 'seat-badge' + (on ? ' on' : '');
  }

  function fillSeatBox(seat, info) {
    const s = AI_SEATS[seat];
    const box = $('#seat_' + seat);
    if (!box) return;
    $('#seatKey_' + seat).value = info.key || '';
    $('#seatKey_' + seat).placeholder = s.keyPlaceholder;
    $('#seatModel_' + seat).value = info.model || '';
    $('#seatModel_' + seat).placeholder = s.model;
    renderSeatBadge(seat);
    setStatus('seatStatus_' + seat, info.key ? (s.label + ' 열쇠 저장됨 — 연결 시험으로 확인하시오') : '선택 사항 — 열쇠를 넣으면 이 정승이 답합니다', 'info');
  }

  /* DB에서 열쇠를 받아온 뒤 화면(설정 칸·배지·⚑ AI 비서·안내문)을 바로 갱신한다 */
  function syncAiUi() {
    const ai = readAI();
    AI_ORDER.forEach(function (seat) { fillSeatBox(seat, ai[seat] || { key: '', model: '' }); });
    const tg = $('#aiToggle');
    if (tg && aiTogglePref() == null) {
      const on = anyKey().length > 0;
      tg.setAttribute('aria-pressed', on ? 'true' : 'false');
      tg.classList.toggle('on', on);
    }
    const hint = $('#hallHint');
    if (hint) hint.textContent = hallHint();
    /* 단톡방을 보고 있으면 열쇠 자동 연결 직후 참여 칩(활성/잠금)을 바로 맞춘다 */
    if (active === 'groupchat') renderGroupChat();
  }

  function openSettings() {
    const c = Store.cfg();
    $('#dbUrl').value = c.url || DEFAULT_DB_URL;
    $('#dbUrl').placeholder = DEFAULT_DB_URL;
    /* 전하 로그인 토큰은 1시간이면 만료되는 것이라 입력칸에 보여 주지 않는다 */
    $('#dbAuth').value = (c.auth && !(isDefaultDb(c.url) && Auth.signedIn())) ? c.auth : '';
    updateAuthUi();
    const ai = readAI();
    AI_ORDER.forEach(function (seat) { fillSeatBox(seat, ai[seat] || { key: '', model: '' }); });
    let dbMsg;
    if (mode === 'fb') dbMsg = '실시간 모드로 연결되어 있습니다';
    else if (!c.url) dbMsg = '한지 모드로 지정되어 있습니다 — ‘연결’을 누르면 위 기본 주소로 실시간 연결합니다';
    else dbMsg = '한지 모드로 동작 중입니다 — 실시간 연결을 다시 하려면 ‘연결’을 누르십시오';
    setStatus('dbStatus', dbMsg, mode === 'fb' ? 'ok' : 'info');
    renderTokens();
    $('#settingsModal').hidden = false;
    document.body.classList.add('modal-open');
  }
  function closeSettings() {
    $('#settingsModal').hidden = true;
    if (!($('#installModal') && !$('#installModal').hidden)) document.body.classList.remove('modal-open');
  }
  function setStatus(id, msg, kind) {
    const box = $('#' + id);
    if (!box) return;
    box.textContent = msg;
    box.className = 'status ' + (kind || '');
  }
  function renderTokens() {
    const box = $('#tokenList');
    if (!box) return;
    box.innerHTML = pickles().map(function (p) {
      const tok = state.tokens[p.id] ? state.tokens[p.id].token : '—';
      return '<div class="tok-row"><span class="tok-name">' + esc(p.name) + '</span>' +
        '<code>' + esc(tok) + '</code>' +
        '<button class="btn btn-mini" data-copy="' + esc(p.id) + '">주소 복사</button></div>';
    }).join('');
  }

  function bindSettings() {
    $('#dbSave').addEventListener('click', async function () {
      const url = $('#dbUrl').value.trim() || DEFAULT_DB_URL;
      const manual = $('#dbAuth').value.trim();
      setStatus('dbStatus', '연결하는 중…', 'info');
      try {
        if (!manual && isDefaultDb(url)) {
          await Store.connectAuth(url, '');
        } else {
          await Store.connect({ url: url, auth: manual });
        }
        setStatus('dbStatus', '연결되었습니다. 이제 회의실·보드·비서 상태가 실시간으로 오갑니다.', 'ok');
        toast('실시간 DB에 연결되었습니다');
        renderTokens();
        pullAiKeysFromRemote();
      } catch (err) {
        Store.useLocal();
        const m = String((err && err.message) || err);
        setStatus('dbStatus', '연결 실패: ' + m + ' — 주소와 규칙을 확인하십시오.', 'err');
      }
    });

    $('#dbTest').addEventListener('click', async function () {
      const url = $('#dbUrl').value.trim().replace(/\/+$/, '');
      if (!url) { setStatus('dbStatus', 'DB 주소를 넣어 주십시오', 'err'); return; }
      const tok = $('#dbAuth').value.trim();
      const full = (/^https?:\/\//i.test(url) ? url : 'https://' + url) + '/.json' + (tok ? '?auth=' + encodeURIComponent(tok) : '');
      setStatus('dbStatus', '확인하는 중…', 'info');
      try {
        const r = await fetch(full);
        if (r.ok) setStatus('dbStatus', 'DB 응답 정상 (HTTP ' + r.status + ')', 'ok');
        else setStatus('dbStatus', 'DB 응답 HTTP ' + r.status + ' — 주소와 규칙, 로그인 상태를 확인하십시오', 'err');
      } catch (err) {
        setStatus('dbStatus', '연결할 수 없습니다: ' + (err.message || err), 'err');
      }
    });

    $('#dbLocal').addEventListener('click', function () {
      Store.localOnly();
      authHidden = true;
      updateAuthUi();
      setStatus('dbStatus', '한지 모드(이 브라우저 저장)로 돌아왔습니다.', 'info');
      toast('한지 모드로 전환했습니다');
    });

    AI_ORDER.forEach(function (seat) {
      const s = AI_SEATS[seat];
      $('#seatSave_' + seat).addEventListener('click', function () {
        saveAISeat(seat, $('#seatKey_' + seat).value, $('#seatModel_' + seat).value);
        fillSeatBox(seat, readAI()[seat]);
        backupAiKeyToRemote(seat);
        setStatus('seatStatus_' + seat, '저장했습니다. 이 브라우저에만 보관됩니다.', 'ok');
        toast(s.name + '의 열쇠를 저장했습니다' + (hasKey(seat) ? ' — 이제 부르면 답합니다' : ''));
        /* 토글을 직접 끈 적이 없으면, 대청마루 버튼도 새 설정을 따라가게 한다 */
        if (aiTogglePref() == null) {
          const tg = $('#aiToggle');
          if (tg) {
            const on = anyKey().length > 0;
            tg.setAttribute('aria-pressed', on ? 'true' : 'false');
            tg.classList.toggle('on', on);
          }
        }
        const hint = $('#hallHint');
        if (hint) hint.textContent = hallHint();
      });
      $('#seatTest_' + seat).addEventListener('click', async function () {
        saveAISeat(seat, $('#seatKey_' + seat).value, $('#seatModel_' + seat).value);
        fillSeatBox(seat, readAI()[seat]);
        backupAiKeyToRemote(seat);
        if (!hasKey(seat)) { setStatus('seatStatus_' + seat, '먼저 API Key를 넣으십시오', 'err'); return; }
        setStatus('seatStatus_' + seat, '시험 중…', 'info');
        try {
          const reply = await callAI([{ role: 'user', content: '전하께 한 줄로 문안 인사를 올리시오.' }], seat);
          setStatus('seatStatus_' + seat, '응답: ' + reply, 'ok');
        } catch (err) {
          setStatus('seatStatus_' + seat, '실패: ' + (err.message || err), 'err');
        }
      });
      $('#seatKey_' + seat).addEventListener('change', function () { renderSeatBadge(seat); });
    });

    $('#tokenList').addEventListener('click', function (e) {
      const b = e.target.closest('[data-copy]');
      if (b) aiAddress(b.getAttribute('data-copy'));
    });

    $('#resetLocal').addEventListener('click', function () {
      if (!window.confirm('이 브라우저의 대화·보드·메모를 모두 지웁니다. 계속하시겠습니까?')) return;
      Store.dropLocal();
      Store.useLocal();
      toast('한지 모드 기록을 지웠습니다');
      renderTokens();
    });
  }

  return { boot: boot, toast: toast, syncAiUi: syncAiUi };
})();

if (!window.__NO_BOOT__) App.boot();
