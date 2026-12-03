'use strict';

/* =====================================================================
   조선 궁궐 피클 비서실 · app.js
   한지 모드(localStorage)  ↔  실시간 모드(Firebase Realtime Database REST)
   - 설정은 브라우저 localStorage 에만 저장합니다.
   ===================================================================== */

/* ------------------------------ 기본 정의 ------------------------------ */

const ROOMS = [
  { id: 'throne',      hanja: '御殿',   name: '어전',        sub: '전하 집무실',         note: '어명이 내려지는 곳' },
  { id: 'secretariat', hanja: '秘書室', name: '비서실',      sub: '영의정 소신의 자리',   note: '피클들이 출근하는 곳' },
  { id: 'hall',        hanja: '大廳',   name: '대청마루',    sub: '실시간 회의실',       note: '이야기를 나누는 곳' },
  { id: 'library',     hanja: '弘文館', name: '홍문관 서고', short: '홍문관', sub: '어명 작업 보드 · 메모', note: '일과 기록을 쌓는 곳' }
];
const ROOM_MAP = {};
ROOMS.forEach(function (r) { ROOM_MAP[r.id] = r; });

/* 삼정승 체제 — 영의정 소신 · 좌의정 클로드 · 우의정 제미나이.
   post 는 어좌 앞 마루에 나란히 서는 자리(마루 plan 좌표). */
const PICKLE_DEFAULTS = [
  { id: 'sosin',  name: '영의정 소신',   mark: 'ㄱ', color: '#a3261d', role: '영의정 · 전담 비서',   home: 'secretariat', status: 'idle', post: { u: 0.610, w: 0.582 } },
  { id: 'claude', name: '좌의정 클로드', mark: '좌', color: '#6d28d9', role: '좌의정 · 즉답·전략',   home: 'secretariat', status: 'idle', post: { u: 0.471, w: 0.721 } },
  { id: 'gemini', name: '우의정 제미나이', mark: '우', color: '#2563eb', role: '우의정 · 즉답·요약', home: 'secretariat', status: 'idle', post: { u: 0.748, w: 0.444 } }
];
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
const COLLS = ['chat', 'board', 'memos', 'pickles', 'tokens'];
const CFG_KEY = 'josen.db.v1';
const DEFAULT_DB_URL = 'https://joseon-pickle-office-default-rtdb.firebaseio.com';
const AI_KEY = 'josen.ai.v1';
const AI_TOGGLE_KEY = 'josen.ai.v1.toggle';
const MAX_CHAT = 120;

/* AI 정승 두 자리 — 제미나이(우의정) · 클로드(좌의정)를 함께 저장한다 */
const AI_ORDER = ['gemini', 'claude'];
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
  }
};
/* 대청마루 호칭 → 부를 정승 */
const AI_MENTIONS = {
  '클로드': ['claude'], 'claude': ['claude'], '좌의정': ['claude'], '좌의정클로드': ['claude'],
  '제미나이': ['gemini'], '제미니': ['gemini'], 'gemini': ['gemini'], '우의정': ['gemini'], '우의정제미나이': ['gemini'],
  '삼정승': ['gemini', 'claude'], '회의': ['gemini', 'claude'], '정승': ['gemini', 'claude'], '모두': ['gemini', 'claude'],
  '소신': ['sosin'], '영의정': ['sosin']
};

/* ------------------------------ 작은 도구 ------------------------------ */

function $(sel, root) { return (root || document).querySelector(sel); }
function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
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
  return 'hall';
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

  function emptyState() { return { chat: {}, board: {}, memos: {}, pickles: {}, tokens: {} }; }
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
  async function fbSnapshot() {
    const r = await fetch(fbUrl(''));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (await r.json()) || {};
  }
  async function fbPut(path, value) {
    if (mode !== 'fb') return;
    try {
      const r = await fetch(fbUrl(path), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value)
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
    } catch (err) {
      fail('실시간 DB 저장에 실패했습니다 (' + err.message + ')');
    }
  }
  function adopt(remote) {
    const s = emptyState();
    COLLS.forEach(function (c) {
      const v = remote ? remote[c] : null;
      s[c] = (v && typeof v === 'object') ? v : {};
    });
    state = s;
  }
  function startStream() {
    stopStream();
    try {
      es = new EventSource(fbUrl(''));
      es.onopen = function () { sseOk = true; };
      /* Firebase REST 스트리밍은 'event: put / patch' 로 보낸다.
         onmessage 만 붙이면 이름 없는 이벤트만 받으므로 이름별로도 직접 받는다. */
      function onDelta(ev) {
        sseOk = true;
        let d = null;
        try { d = JSON.parse(ev.data); } catch (e) { return; }
        if (!d) return;
        if (d.path === '/' || d.path === '' || typeof d.path === 'undefined') {
          adopt(d.data);
          seed();
          emit();
          return;
        }
        const parts = String(d.path).split('/').filter(Boolean);
        const coll = parts[0];
        if (COLLS.indexOf(coll) < 0) return;
        if (parts.length === 1) {
          if (ev.type === 'patch' && d.data && typeof d.data === 'object') {
            Object.keys(d.data).forEach(function (k) {
              if (d.data[k] === null) delete state[coll][k];
              else state[coll][k] = d.data[k];
            });
          } else {
            state[coll] = d.data || {};
          }
        } else {
          const id = parts[1];
          if (d.data === null) delete state[coll][id];
          else state[coll][id] = d.data;
        }
        emit();
      }
      es.onmessage = onDelta;
      ['put', 'patch'].forEach(function (name) { es.addEventListener(name, onDelta); });
      es.onerror = function () {
        sseOk = false;
        startPoll();
      };
    } catch (e) {
      startPoll();
    }
  }
  function startPoll() {
    if (poll) return;
    poll = setInterval(async function () {
      if (mode !== 'fb' || sseOk) return;
      try {
        const remote = await fbSnapshot();
        adopt(remote);
        seed();
        emit();
      } catch (e) { /* 다음 차례에 재시도 */ }
    }, 4000);
  }
  function stopStream() {
    if (es) { try { es.close(); } catch (e) {} es = null; }
    sseOk = false;
  }
  function stopRemote() {
    stopStream();
    if (poll) { clearInterval(poll); poll = null; }
  }

  async function connect(conf) {
    cfg = { url: String(conf.url || '').trim(), auth: String(conf.auth || '').trim() };
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    stopRemote();
    mode = 'fb';
    const remote = await fbSnapshot();
    adopt(remote);
    seed();
    startStream();
    startPoll();
    emit();
    return mode;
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

  /* --- 공개 API --- */
  return {
    subscribe: function (fn) { subs.push(fn); fn(state, mode); },
    state: snapshot,
    mode: function () { return mode; },
    cfg: function () { return { url: cfg.url, auth: cfg.auth }; },
    connect: connect,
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
    rerollToken: function (id) { put('tokens', id, { token: makeToken(), ts: nowMs() }); }
  };
})();

/* ------------------------------ AI 연결 ------------------------------ */

/* 새 구조: { v:2, gemini:{key,model}, claude:{key,model} }
   옛 구조 { provider, key, model } 는 읽을 때 자동으로 새 칸으로 옮긴다. */
function emptyAI() {
  return { gemini: { key: '', model: '' }, claude: { key: '', model: '' } };
}
function readAI() {
  const out = emptyAI();
  let o = null;
  try { o = JSON.parse(localStorage.getItem(AI_KEY) || 'null'); } catch (e) { o = null; }
  if (!o || typeof o !== 'object') return out;
  if (o.gemini || o.claude) {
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
    else if (p === 'gemini') out.gemini = { key: key, model: model };
    else out.legacy = { provider: p, key: key, model: model };   /* 다른 제공자 열쇠도 지우지 않는다 */
  }
  return out;
}
function writeAI(o) {
  let prev = {};
  try { prev = JSON.parse(localStorage.getItem(AI_KEY) || '{}') || {}; } catch (e) { prev = {}; }
  const next = { v: 2, gemini: { key: '', model: '' }, claude: { key: '', model: '' } };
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
function hasKey(seat) { return !!(readAI()[seat] && readAI()[seat].key); }
function anyKey() { return AI_ORDER.filter(hasKey); }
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
  return '';
}

async function callAI(history, seatId) {
  const seat = AI_SEATS[seatId] || AI_SEATS.gemini;
  const ai = readAI()[seat.id] || { key: '', model: '' };
  if (!ai.key) throw new Error(seat.name + '의 열쇠가 없습니다. ⚙️ 설정 → AI 비서에 키를 넣으시오.');
  const model = ai.model || seat.model;
  const sys = seat.sys;

  if (seat.id === 'gemini') {
    const body = {
      contents: history.map(function (m) {
        return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] };
      }),
      systemInstruction: { parts: [{ text: sys }] },
      generationConfig: { maxOutputTokens: 600, temperature: 0.8 }
    };
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(ai.key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(errText(d) || ('Gemini HTTP ' + r.status));
    const cand = d.candidates && d.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) ? cand.content.parts : [];
    const out = parts.map(function (p) { return p.text || ''; }).join('').trim();
    return out || '(빈 응답)';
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
    body: JSON.stringify({ model: model, max_tokens: 600, system: sys, messages: history })
  });
  const d = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error(errText(d) || ('Anthropic HTTP ' + r.status));
  const out = (d.content || []).map(function (c) { return c.text || ''; }).join('').trim();
  return out || '(빈 응답)';
}

/* =====================================================================
   궁궐 그림 · 아바타
   ===================================================================== */

var ART_SEQ = 0;
function artId(base) { ART_SEQ += 1; return base + ART_SEQ; }

function shade(hex, amt) {
  var h = String(hex || '#666666').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  var r = parseInt(h.slice(0, 2), 16) || 0;
  var g = parseInt(h.slice(2, 4), 16) || 0;
  var b = parseInt(h.slice(4, 6), 16) || 0;
  function mix(v) {
    var target = amt < 0 ? 0 : 255;
    var p = Math.abs(amt);
    return Math.round(v + (target - v) * p);
  }
  return 'rgb(' + mix(r) + ',' + mix(g) + ',' + mix(b) + ')';
}

function svgOpen(w, h) {
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true" focusable="false">';
}

function sparkArt(x, y, s, fill) {
  return '<path d="M' + x + ' ' + (y - s) + ' L' + (x + s * 0.3) + ' ' + (y - s * 0.3) + ' L' + (x + s) + ' ' + y +
    ' L' + (x + s * 0.3) + ' ' + (y + s * 0.3) + ' L' + x + ' ' + (y + s) +
    ' L' + (x - s * 0.3) + ' ' + (y + s * 0.3) + ' L' + (x - s) + ' ' + y +
    ' L' + (x - s * 0.3) + ' ' + (y - s * 0.3) + ' Z" fill="' + (fill || '#e8c860') + '"/>';
}

function brushArt(x, y, rot) {
  return '<g transform="translate(' + x + ',' + y + ') rotate(' + rot + ')">' +
    '<rect x="-1.7" y="-27" width="3.4" height="20" rx="1.7" fill="#8a5a2c"/>' +
    '<path d="M-2.6 -6 h5.2 l1.5 9 h-8.2 z" fill="#33333c"/>' +
    '<rect x="-1.7" y="-9" width="3.4" height="3.4" fill="#c9a227"/>' +
    '</g>';
}

/* --- 웹툰(근육조선)풍 조선 캐릭터 · 공통 부품 ---
   3~3.5등신 · 떡 벌어진 어깨 · 굵은 잉크 선 · 강한 명암 */
var FIG_INK = '#1b0f08';
var FIG_LINE = '#241408';

function figDefs(id, rb) {
  return '<defs>' +
    '<linearGradient id="' + id + 'robe" x1=".1" y1="0" x2=".7" y2="1">' +
      '<stop offset="0" stop-color="' + shade(rb[0], .08) + '"/>' +
      '<stop offset=".34" stop-color="' + rb[0] + '"/>' +
      '<stop offset=".62" stop-color="' + rb[1] + '"/>' +
      '<stop offset="1" stop-color="' + rb[2] + '"/>' +
    '</linearGradient>' +
    '<linearGradient id="' + id + 'sleeve" x1="0" y1="0" x2=".45" y2="1">' +
      '<stop offset="0" stop-color="' + shade(rb[0], -.1) + '"/>' +
      '<stop offset=".5" stop-color="' + rb[1] + '"/>' +
      '<stop offset="1" stop-color="' + shade(rb[2], -.26) + '"/>' +
    '</linearGradient>' +
    '<linearGradient id="' + id + 'skin" x1=".28" y1="0" x2=".78" y2="1">' +
      '<stop offset="0" stop-color="#ffeedd"/><stop offset=".45" stop-color="#f9d6b2"/><stop offset="1" stop-color="#dfa87c"/>' +
    '</linearGradient>' +
    '<linearGradient id="' + id + 'hair" x1=".2" y1="0" x2=".8" y2="1">' +
      '<stop offset="0" stop-color="#5a3c28"/><stop offset=".35" stop-color="#2b1a10"/><stop offset="1" stop-color="#120a05"/>' +
    '</linearGradient>' +
    '<linearGradient id="' + id + 'hat" x1=".18" y1="0" x2=".8" y2="1">' +
      '<stop offset="0" stop-color="#5d5d70"/><stop offset=".42" stop-color="#282833"/><stop offset="1" stop-color="#0b0b11"/>' +
    '</linearGradient>' +
    '<linearGradient id="' + id + 'gold" x1="0" y1="0" x2=".45" y2="1">' +
      '<stop offset="0" stop-color="#fff5cc"/><stop offset=".4" stop-color="#eccd67"/><stop offset="1" stop-color="#9c6d15"/>' +
    '</linearGradient>' +
    '<radialGradient id="' + id + 'iris" cx=".4" cy=".28" r=".85">' +
      '<stop offset="0" stop-color="#7e9dc4"/><stop offset=".38" stop-color="#2d3d58"/><stop offset="1" stop-color="#0c1017"/>' +
    '</radialGradient>' +
    '<radialGradient id="' + id + 'floor" cx=".5" cy=".5" r=".5">' +
      '<stop offset="0" stop-color="#190d02" stop-opacity=".55"/><stop offset=".55" stop-color="#190d02" stop-opacity=".24"/><stop offset="1" stop-color="#190d02" stop-opacity="0"/>' +
    '</radialGradient>' +
  '</defs>';
}

/* 웹툰 눈 — 굵은 윗눈꺼풀 선 · 단단한 눈매 */
function eyeArt(id, cx, cy) {
  return '<g>' +
    '<path d="M' + (cx - 5.9) + ' ' + (cy - .6) + ' Q' + (cx - 4.4) + ' ' + (cy - 6.2) + ' ' + (cx + 1.2) + ' ' + (cy - 6) +
      ' Q' + (cx + 5.4) + ' ' + (cy - 5.6) + ' ' + (cx + 6) + ' ' + (cy + 1) + ' Q' + (cx + 2.6) + ' ' + (cy + 5.8) + ' ' + (cx - 3) + ' ' + (cy + 4.6) +
      ' Q' + (cx - 5.8) + ' ' + (cy + 3.4) + ' ' + (cx - 5.9) + ' ' + (cy - .6) + ' Z" fill="#fffdf6"/>' +
    '<ellipse cx="' + (cx + .3) + '" cy="' + (cy - .2) + '" rx="3.5" ry="4.5" fill="url(#' + id + 'iris)"/>' +
    '<ellipse cx="' + (cx + .3) + '" cy="' + (cy - 1) + '" rx="1.7" ry="2.3" fill="#0b0f16"/>' +
    '<circle cx="' + (cx - 1.2) + '" cy="' + (cy - 2.4) + '" r="1.6" fill="#ffffff"/>' +
    '<circle cx="' + (cx + 1.9) + '" cy="' + (cy + 2.1) + '" r=".85" fill="#c8e8ff" opacity=".95"/>' +
    '<path d="M' + (cx - 6.4) + ' ' + (cy - 1.4) + ' Q' + (cx - 5) + ' ' + (cy - 7) + ' ' + (cx + 1.2) + ' ' + (cy - 6.8) +
      ' Q' + (cx + 5.6) + ' ' + (cy - 6.4) + ' ' + (cx + 6.6) + ' ' + (cy - 1) + '" fill="none" stroke="' + FIG_INK + '" stroke-width="2.1" stroke-linecap="round"/>' +
  '</g>';
}

/* 웹툰 얼굴 — 굵은 눈썹 · 곧은 코 · 단단한 입 · 턱선 음영 / 수염 */
function faceArt(id, o) {
  o = o || {};
  var brow = o.brow || 'firm';
  var browArt = brow === 'angry'
    ? '<path d="M36.6 19.6 L45.6 21.6 M63.4 19.6 L54.4 21.6" fill="none" stroke="' + FIG_INK + '" stroke-width="2.4" stroke-linecap="round"/>'
    : '<path d="M36.4 20.6 Q41.4 17.8 46.2 19.6 M63.6 20.6 Q58.6 17.8 53.8 19.6" fill="none" stroke="' + FIG_INK + '" stroke-width="2.3" stroke-linecap="round"/>';
  var mouth;
  if (o.mouth === 'o') {
    mouth = '<path d="M46.4 41.6 q3.6 -1.4 7.2 0 q-1.4 4.6 -3.6 4.6 q-2.2 0 -3.6 -4.6 Z" fill="#8e3a2c" stroke="' + FIG_INK + '" stroke-width="1.2" stroke-linejoin="round"/>';
  } else if (o.mouth === 'smirk') {
    mouth = '<path d="M46.2 41.8 q4.4 2.6 8.4 -.8" fill="none" stroke="' + FIG_INK + '" stroke-width="1.8" stroke-linecap="round"/>';
  } else {
    mouth = '<path d="M46.2 41.6 q3.8 2.4 7.6 0" fill="none" stroke="' + FIG_INK + '" stroke-width="1.8" stroke-linecap="round"/>';
  }
  var beard = o.beard
    ? '<path d="M38.8 36.4 Q38.4 44 44 48.4 Q47 50.6 50 50.6 Q53 50.6 56 48.4 Q61.6 44 61.2 36.4 Q58 41.4 54.4 42.6 Q52 43.4 50 43.4 Q48 43.4 45.6 42.6 Q42 41.4 38.8 36.4 Z" fill="url(#' + id + 'hair)" opacity=".92"/>' +
      '<path d="M45.4 38.6 q4.6 1.4 9.2 0 q-1 2.2 -4.6 2.2 q-3.6 0 -4.6 -2.2 Z" fill="#2b1a10"/>' +
      '<path d="M46.2 41.6 q3.8 2.4 7.6 0" fill="none" stroke="#8e3a2c" stroke-width="1.4" stroke-linecap="round"/>'
    : mouth;
  return '' +
    '<g class="eyes">' + eyeArt(id, 43, 28.4) + eyeArt(id, 57, 28.4) + '</g>' +
    browArt +
    '<path d="M50 31.4 q-1 4.4 .4 5.8" fill="none" stroke="#c98a62" stroke-width="1.2" stroke-linecap="round" opacity=".9"/>' +
    '<ellipse cx="34.8" cy="33.6" rx="4.2" ry="2.4" fill="#e07a5f" opacity=".3"/>' +
    '<ellipse cx="65.2" cy="33.6" rx="4.2" ry="2.4" fill="#e07a5f" opacity=".3"/>' +
    beard;
}

/* 뒤머리 · 앞머리 · 귀 */
function hairArt(id) {
  return '<path d="M50 8.2 C62.6 8.2 72.2 16.4 72.2 28.8 C72.2 38.4 68.6 45.8 62.4 49.6 C59.4 51.4 55.6 52.2 50 52.2 C44.4 52.2 40.6 51.4 37.6 49.6 C31.4 45.8 27.8 38.4 27.8 28.8 C27.8 16.4 37.4 8.2 50 8.2 Z" fill="url(#' + id + 'hair)"/>' +
    '<ellipse cx="31.6" cy="32.6" rx="2.9" ry="4.1" fill="#f6d0ac" stroke="#c99a72" stroke-width=".7"/>' +
    '<ellipse cx="68.4" cy="32.6" rx="2.9" ry="4.1" fill="#f6d0ac" stroke="#c99a72" stroke-width=".7"/>' +
    '<path d="M50 9.8 C60.8 9.8 68.6 16.8 68.6 27.6 C68.6 33.2 66.8 37.6 63.4 41.2 L57.6 47.8 C55.2 50.2 52.6 51.4 50 51.4 C47.4 51.4 44.8 50.2 42.4 47.8 L36.6 41.2 C33.2 37.6 31.4 33.2 31.4 27.6 C31.4 16.8 39.2 9.8 50 9.8 Z" fill="url(#' + id + 'skin)" stroke="#c79a72" stroke-width="1.3"/>' +
    '<path d="M31 27.4 C30 15.4 39 8 50 8 C61 8 70 15.4 69 27.4 C66.4 21.6 63 18.6 59 17.4 C55.4 21 53 21.2 50.4 19.4 C48 21.8 45 22 42.6 19.4 C38.8 20.6 35.2 23 31 27.4 Z" fill="url(#' + id + 'hair)" stroke="' + FIG_LINE + '" stroke-width="1.1"/>' +
    '<path d="M31.4 27.6 Q29 36 30.2 45.4 Q30.8 49.2 33.2 50.4 Q32.4 39.6 35.2 30.6 Z" fill="url(#' + id + 'hair)"/>' +
    '<path d="M68.6 27.6 Q71 36 69.8 45.4 Q69.2 49.2 66.8 50.4 Q67.6 39.6 64.8 30.6 Z" fill="url(#' + id + 'hair)"/>' +
    '<path d="M36.4 14.6 Q45 10.2 55.4 11.4" fill="none" stroke="rgba(255,255,255,.24)" stroke-width="2.2" stroke-linecap="round"/>' +
    '<path d="M31.2 12.4 Q43 5.6 58 7.8" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="1.5" stroke-linecap="round"/>';
}

/* 익선관 — 전하 */
function ikseonArt(id) {
  return '<g class="hat">' +
    '<ellipse cx="34.2" cy="14.2" rx="6" ry="6.6" fill="url(#' + id + 'hat)" stroke="#08080d" stroke-width="1.2"/>' +
    '<ellipse cx="65.8" cy="14.2" rx="6" ry="6.6" fill="url(#' + id + 'hat)" stroke="#08080d" stroke-width="1.2"/>' +
    '<ellipse cx="32.6" cy="11.8" rx="2" ry="1.5" fill="rgba(255,255,255,.2)"/>' +
    '<path d="M36.4 23.6 Q36.4 4.2 50 4.2 Q63.6 4.2 63.6 23.6 Z" fill="url(#' + id + 'hat)" stroke="#08080d" stroke-width="1.4"/>' +
    '<path d="M39.4 10 Q50 5.6 60.6 10" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="1.6"/>' +
    '<rect x="31.8" y="19.8" width="36.4" height="6.6" rx="3.3" fill="#08080e" stroke="#000" stroke-width=".8"/>' +
    '<rect x="31.8" y="19.8" width="36.4" height="2" rx="1" fill="url(#' + id + 'gold)"/>' +
    '<circle cx="50" cy="10.4" r="2.2" fill="url(#' + id + 'gold)" stroke="#7d5a12" stroke-width=".5"/>' +
    '</g>';
}

/* 사모 — 정승 (양쪽 뿔) */
function samoArt(id, gold) {
  return '<g class="hat">' +
    '<path d="M32 22.4 L10.6 15 Q9 14.6 9.8 16.4 L30.6 26 Z" fill="#141419" stroke="#000" stroke-width=".9"/>' +
    '<path d="M68 22.4 L89.4 15 Q91 14.6 90.2 16.4 L69.4 26 Z" fill="#141419" stroke="#000" stroke-width=".9"/>' +
    '<path d="M35 24.6 Q35 4.6 50 4.6 Q65 4.6 65 24.6 Z" fill="url(#' + id + 'hat)" stroke="#08080d" stroke-width="1.4"/>' +
    '<path d="M39.2 10.4 Q50 5.8 60.8 10.4" fill="none" stroke="rgba(255,255,255,.17)" stroke-width="1.5"/>' +
    '<rect x="31.4" y="20.6" width="37.2" height="6.2" rx="3.1" fill="#0b0b10" stroke="#000" stroke-width=".8"/>' +
    (gold ? '<rect x="31.4" y="20.6" width="37.2" height="1.8" rx=".9" fill="url(#' + id + 'gold)"/>' : '') +
    '</g>';
}

/* 학 한 마리 (금수 흉배용) */
function craneArt(x, y, s, col) {
  return '<g transform="translate(' + x + ',' + y + ') scale(' + s + ')">' +
    '<path d="M-3 1.6 Q-2.4 -2 .2 -1.7 Q2.8 -1.4 2.8 1.3 Q0 2.9 -3 1.6 Z" fill="' + col + '" stroke="rgba(0,0,0,.45)" stroke-width=".35"/>' +
    '<path d="M-2.4 -.5 L-4.8 -3.8" fill="none" stroke="' + col + '" stroke-width=".95" stroke-linecap="round"/>' +
    '<circle cx="-5.1" cy="-4.1" r=".7" fill="#c0392b"/>' +
    '<path d="M-5.8 -4.3 L-7.2 -3.9" fill="none" stroke="' + col + '" stroke-width=".55" stroke-linecap="round"/>' +
    '<path d="M-1.5 2 L-1.5 4 M1.2 2 L1.2 4" fill="none" stroke="' + col + '" stroke-width=".5"/>' +
    '<path d="M.6 -1.4 Q2 -3.2 4 -2.4" fill="none" stroke="' + col + '" stroke-width=".8" stroke-linecap="round"/>' +
    '</g>';
}

/* 정1품 쌍학 흉배 */
function hyungbaeArt(id) {
  return '<g class="hyungbae">' +
    '<path d="M40.8 66.4 h18.4 a1.9 1.9 0 0 1 1.9 1.9 v13 a1.9 1.9 0 0 1 -1.9 1.9 h-18.4 a1.9 1.9 0 0 1 -1.9 -1.9 v-13 a1.9 1.9 0 0 1 1.9 -1.9 z" fill="#10243a" stroke="url(#' + id + 'gold)" stroke-width="1.8"/>' +
    '<path d="M40.4 68.2 h19.2 v12 h-19.2 z" fill="#091c2e" opacity=".65"/>' +
    '<path d="M43.4 83.8 q3.4 -2.6 6.6 0 q3.4 -2.6 6.6 0" fill="none" stroke="url(#' + id + 'gold)" stroke-width=".7" opacity=".6"/>' +
    '<circle cx="50" cy="67.4" r="1.1" fill="url(#' + id + 'gold)"/>' +
    craneArt(45.9, 75.4, .92, '#fdf3da') +
    craneArt(54.1, 75.4, .92, '#fdf3da') +
    '</g>';
}

/* 손에 드는 물건 */
function sdPropArt(kind) {
  if (kind === 'brush') {
    return '<g transform="translate(70.2,96.4) rotate(15)">' +
      '<rect x="-1.7" y="-25" width="3.4" height="18" rx="1.7" fill="#8a5a2c" stroke="#3a2410" stroke-width=".6"/>' +
      '<rect x="-1.9" y="-8.6" width="3.8" height="3.2" rx=".6" fill="#c9a227"/>' +
      '<path d="M-2.8 -25 h5.6 l1.5 -8.4 h-8.6 z" fill="#26262e" stroke="#0e0e14" stroke-width=".5"/>' +
      '</g>';
  }
  if (kind === 'fan') {
    return '<g transform="translate(27,97.8) rotate(-17)">' +
      '<path d="M0 0 L -17 -13.4 A 21.4 21.4 0 0 1 15 -9 Z" fill="#f8eed6" stroke="#3a2410" stroke-width="1.3"/>' +
      '<path d="M0 0 L -10 -9 M0 0 L -3.4 -13.2 M0 0 L 4.6 -11.4 M0 0 L 11.6 -9.2" stroke="#bda67c" stroke-width=".85"/>' +
      '<path d="M0 0 L -1.8 -13.8" stroke="#a3261d" stroke-width="1.3"/>' +
      '<circle cx="0" cy="0" r="1.9" fill="#c9a227" stroke="#3a2410" stroke-width=".5"/>' +
      '</g>';
  }
  if (kind === 'scroll') {
    return '<g transform="translate(72,95.8) rotate(-9)">' +
      '<rect x="-6" y="-21" width="12" height="21" rx="2.2" fill="#fbf3df" stroke="#3a2410" stroke-width="1.1"/>' +
      '<rect x="-7.2" y="-24.2" width="14.4" height="5.2" rx="2.6" fill="#e9d6ad" stroke="#3a2410" stroke-width="1"/>' +
      '<rect x="-7.2" y="-0.6" width="14.4" height="5.2" rx="2.6" fill="#e9d6ad" stroke="#3a2410" stroke-width="1"/>' +
      '<path d="M-5.2 -13 H 5.2" stroke="#c9a227" stroke-width="1.4"/>' +
      '<path d="M-3 -8.4 H 3" stroke="#c9a227" stroke-width=".9" opacity=".7"/>' +
      '</g>';
  }
  return '';
}

/* ============ 현수 전하 · 곤룡포(금실 오조룡 보 · 금대 · 익선관) ============ */
var KING_ROBE = ['#f0603f', '#c22f1c', '#731209'];

function kingStanding() {
  var id = artId('kg');
  return svgOpen(100, 136) +
    figDefs(id, KING_ROBE) +
    '<g class="body-grp">' +
      '<ellipse class="floor-sh" cx="50" cy="131" rx="23" ry="4.6" fill="url(#' + id + 'floor)"/>' +
      /* 다리 · 목화 */
      '<g class="foot foot-l">' +
        '<rect x="39.6" y="96" width="8" height="27" rx="4" fill="#3d1a10" stroke="#170b05" stroke-width="1"/>' +
        '<path d="M38.4 120.4 q-1.6 1.2 -1.2 3.6 q.4 2.8 3.4 2.8 h8 q2.8 0 2.8 -2.6 q0 -2.4 -1.8 -3.8 Z" fill="#150c06" stroke="#000" stroke-width="1.1"/>' +
      '</g>' +
      '<g class="foot foot-r">' +
        '<rect x="52.4" y="96" width="8" height="27" rx="4" fill="#3d1a10" stroke="#170b05" stroke-width="1"/>' +
        '<path d="M51.2 120.4 q-1.6 1.2 -1.2 3.6 q.4 2.8 3.4 2.8 h8 q2.8 0 2.8 -2.6 q0 -2.4 -1.8 -3.8 Z" fill="#150c06" stroke="#000" stroke-width="1.1"/>' +
      '</g>' +
      /* 곤룡포 — 넓은 어깨 · 좁은 허리 · 퍼지는 자락 */
      '<path d="M50 50.4 C41 50.4 32.4 52.4 29.6 57.6 C26.4 63.6 26.8 72 27.6 80 C28.4 88 28 94 27.2 98 L21.6 112.6 C20.4 118.4 23.6 122 29.6 122 L70.4 122 C76.4 122 79.6 118.4 78.4 112.6 L72.8 98 C72 94 71.6 88 72.4 80 C73.2 72 73.6 63.6 70.4 57.6 C67.6 52.4 59 50.4 50 50.4 Z" fill="url(#' + id + 'robe)" stroke="' + FIG_LINE + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      /* 명암 — 오른쪽 그늘 */
      '<path d="M61 51.6 C67 53.6 71 57 72 63 C73 70 73 76 72.4 82 C71.6 90 72 96 72.8 100 L78.4 113 C79.6 118 76.8 121.4 71.6 121.4 L66 121.4 C70 118 70.6 113 69.4 107 L64 88 C62.6 81 62.6 70 62.4 61 Z" fill="rgba(40,6,2,.34)"/>' +
      /* 왼쪽 림라이트 */
      '<path d="M33.6 55.6 C30.4 61 30.6 70 31.2 78 C31.8 86 31.4 92 30.6 96.4 L25.4 111.6" fill="none" stroke="rgba(255,214,170,.5)" stroke-width="2" stroke-linecap="round"/>' +
      /* 옷 주름 */
      '<g stroke="rgba(40,6,2,.35)" stroke-width="1.8" fill="none" stroke-linecap="round">' +
        '<path d="M32.6 84 Q34.4 96 32.6 106"/>' +
        '<path d="M41.6 90 Q40.4 102 41.8 114"/>' +
        '<path d="M58.4 90 Q59.6 102 58.2 114"/>' +
        '<path d="M67.4 84 Q65.6 96 67.4 106"/>' +
      '</g>' +
      '<g stroke="rgba(255,205,160,.22)" stroke-width="2" fill="none" stroke-linecap="round">' +
        '<path d="M37 60 Q34 70 34.4 82"/>' +
        '<path d="M44 92 Q43.4 100 44.4 108"/>' +
      '</g>' +
      /* 동정 · 옷깃 */
      '<path d="M39.4 51 Q50 64.4 60.6 51 L64.8 53.8 Q50 72 35.2 53.8 Z" fill="' + shade(KING_ROBE[1], -.08) + '" stroke="' + FIG_LINE + '" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M43.6 51.4 Q50 58.8 56.4 51.4 L58.6 52.8 Q50 62.6 41.4 52.8 Z" fill="#fdf6e6" stroke="#c9ab7c" stroke-width=".9"/>' +
      /* 오조룡 보 (금실) */
      '<g>' +
        '<circle cx="50" cy="72" r="10.4" fill="url(#' + id + 'gold)" stroke="#7d1a13" stroke-width="1.3"/>' +
        '<circle cx="50" cy="72" r="8.2" fill="none" stroke="#8d1f17" stroke-width=".8" opacity=".45"/>' +
        '<path d="M45.4 68.6 q3.6 -4 6 .2 q2.4 4.2 4.6 .4 q1.6 -2.4 -1 -4" fill="none" stroke="#7d1a13" stroke-width="1.7" stroke-linecap="round"/>' +
        '<path d="M44.8 74.4 q2.8 -4.4 5.4 -1 q2.6 3.2 5.2 -1" fill="none" stroke="#7d1a13" stroke-width="1.4" stroke-linecap="round"/>' +
        '<circle cx="58.4" cy="67.4" r="1.1" fill="#7d1a13"/>' +
        '<path d="M42.4 70 q-1.8 -1.6 -2.8 .6 M57.4 77 q1.8 1.6 2.8 -.6" fill="none" stroke="#7d1a13" stroke-width="1.1" stroke-linecap="round"/>' +
      '</g>' +
      /* 금대 */
      '<path d="M27.4 88.4 Q50 93.4 72.6 88.4 L73.4 95.6 Q50 101 26.6 95.6 Z" fill="#b8860f" stroke="#6b4a0c" stroke-width="1.2"/>' +
      '<path d="M27.6 89 Q50 94 72.4 89" fill="none" stroke="#ffe9a6" stroke-width="1.2" opacity=".9"/>' +
      '<rect x="43" y="87.6" width="14" height="10" rx="2.6" fill="url(#' + id + 'gold)" stroke="#6b4a0c" stroke-width="1"/>' +
      '<circle cx="50" cy="92.6" r="2.6" fill="#1f6f66" stroke="#ffe9a6" stroke-width=".8"/>' +
      /* 소매 (쉬는 자세) */
      '<g class="arm-rest">' +
        '<path d="M31.4 54.4 C24 57 20.6 66 19.6 77 C18.8 86.6 19 95.4 20.2 100.8 C21 104.8 24.8 106.4 28.6 104.6 C32.4 102.8 33.2 98.8 33.2 93.4 C33.2 82 35.4 62 38.6 55 Z" fill="url(#' + id + 'sleeve)" stroke="' + FIG_LINE + '" stroke-width="2"/>' +
        '<path d="M68.6 54.4 C76 57 79.4 66 80.4 77 C81.2 86.6 81 95.4 79.8 100.8 C79 104.8 75.2 106.4 71.4 104.6 C67.6 102.8 66.8 98.8 66.8 93.4 C66.8 82 64.6 62 61.4 55 Z" fill="url(#' + id + 'sleeve)" stroke="' + FIG_LINE + '" stroke-width="2"/>' +
        '<path d="M25 64 Q22.4 82 23.6 98" fill="none" stroke="rgba(255,205,160,.26)" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M75 64 Q77.6 82 76.4 98" fill="none" stroke="rgba(40,6,2,.4)" stroke-width="2" stroke-linecap="round"/>' +
        '<ellipse cx="26.4" cy="101.4" rx="5.2" ry="4.8" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
        '<ellipse cx="73.6" cy="101.4" rx="5.2" ry="4.8" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
      '</g>' +
      /* 지시하는 팔 */
      '<g class="arm-point">' +
        '<path d="M64.4 70.6 Q78 67 85.6 56.4" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="13.6" stroke-linecap="round"/>' +
        '<path d="M64.4 70.6 Q78 67 85.6 56.4" fill="none" stroke="' + FIG_LINE + '" stroke-width="15.6" stroke-linecap="round" opacity=".9"/>' +
        '<path d="M64.4 70.6 Q78 67 85.6 56.4" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="13.2" stroke-linecap="round"/>' +
        '<ellipse cx="88.6" cy="52.6" rx="5.6" ry="5.2" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
        '<path d="M91.4 50.2 L96.6 46.4" stroke="#fbd9b7" stroke-width="4.2" stroke-linecap="round"/>' +
        '<g class="point-fx">' +
          '<circle cx="93.4" cy="41.2" r="8.6" fill="none" stroke="#f2c94c" stroke-width="2.4"/>' +
          '<path d="M86.6 35.6 l 1 -5.4 M99.4 47.6 l 5.2 .8 M83 38 l -4.8 -2.6" stroke="#f2c94c" stroke-width="2.2" stroke-linecap="round"/>' +
        '</g>' +
      '</g>' +
      /* 목 · 머리 */
      '<path d="M44.4 44 h11.2 v11.6 a5.6 5.6 0 0 1 -11.2 0 Z" fill="#efbf98" stroke="#c08a60" stroke-width="1"/>' +
      '<ellipse cx="50" cy="56.6" rx="12" ry="3.4" fill="rgba(80,30,6,.22)"/>' +
      hairArt(id) +
      ikseonArt(id) +
      faceArt(id, { mouth: 'smirk', beard: true, brow: 'firm' }) +
      '<g class="work-tool">' + sparkArt(78, 22, 4.6) + sparkArt(21, 17, 3.4) + sparkArt(86, 42, 2.8) + '</g>' +
    '</g>' +
    '</svg>';
}

/* 전하 · 어좌에 앉은 모습 */
function kingSeated() {
  var id = artId('ks');
  return svgOpen(100, 136) +
    figDefs(id, KING_ROBE) +
    '<g class="body-grp">' +
      '<ellipse cx="50" cy="120" rx="32" ry="6" fill="rgba(30,6,2,.34)"/>' +
      /* 의자에 걸터앉아 늘어뜨린 다리 */
      '<g class="foot foot-l">' +
        '<path d="M37.4 104 q-6.4 8.4 -6.8 14.6 q-.4 5.4 5.4 5.4 h9 q4.2 0 3.8 -5 l-1.2 -15 Z" fill="#3d1a10" stroke="#170b05" stroke-width="1"/>' +
        '<path d="M32.6 120.6 q-1.8 1.6 -.8 3.8 q1 2.2 4 2.2 h8.6 q2.8 0 2.6 -2.8 q-.2 -2.2 -2 -3.2 Z" fill="#150c06" stroke="#000" stroke-width="1.1"/>' +
      '</g>' +
      '<g class="foot foot-r">' +
        '<path d="M62.6 104 q6.4 8.4 6.8 14.6 q.4 5.4 -5.4 5.4 h-9 q-4.2 0 -3.8 -5 l1.2 -15 Z" fill="#3d1a10" stroke="#170b05" stroke-width="1"/>' +
        '<path d="M67.4 120.6 q1.8 1.6 .8 3.8 q-1 2.2 -4 2.2 h-8.6 q-2.8 0 -2.6 -2.8 q.2 -2.2 2 -3.2 Z" fill="#150c06" stroke="#000" stroke-width="1.1"/>' +
      '</g>' +
      /* 무릎 위로 퍼진 곤룡포 */
      '<path d="M50 50.4 C41 50.4 32.4 52.4 29.6 57.6 C26.4 63.6 26.8 72 27.6 80 C28.2 86 28 90 26.6 94 L21.8 106 q-2.6 9 5 11.4 q10.4 3.4 23.2 3.4 q12.8 0 23.2 -3.4 q7.6 -2.4 5 -11.4 L73.4 94 C72 90 71.8 86 72.4 80 C73.2 72 73.6 63.6 70.4 57.6 C67.6 52.4 59 50.4 50 50.4 Z" fill="url(#' + id + 'robe)" stroke="' + FIG_LINE + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M61 51.6 C67 53.6 71 57 72 63 C73 70 73 76 72.4 82 C72 87 72.4 91 73.4 95 L77.6 106 q.6 6 -5 8 L66 117 q4 -4 3.4 -10 L64 88 C62.6 81 62.6 70 62.4 61 Z" fill="rgba(40,6,2,.34)"/>' +
      '<path d="M33.6 55.6 C30.4 61 30.6 70 31.2 78" fill="none" stroke="rgba(255,214,170,.45)" stroke-width="2" stroke-linecap="round"/>' +
      /* 무릎 주름 */
      '<g stroke="rgba(40,6,2,.36)" stroke-width="1.8" fill="none" stroke-linecap="round">' +
        '<path d="M31.6 84 Q34.6 96 33 108"/>' +
        '<path d="M41.4 92 Q40 104 41.6 116"/>' +
        '<path d="M58.6 92 Q60 104 58.4 116"/>' +
        '<path d="M68.4 84 Q65.4 96 67 108"/>' +
      '</g>' +
      /* 금대 */
      '<path d="M27.6 86.4 Q50 91.4 72.4 86.4 L73.6 94.4 Q50 100 26.4 94.4 Z" fill="#b8860f" stroke="#6b4a0c" stroke-width="1.2"/>' +
      '<path d="M27.8 87 Q50 92 72.2 87" fill="none" stroke="#ffe9a6" stroke-width="1.2" opacity=".9"/>' +
      '<rect x="43" y="85.6" width="14" height="10" rx="2.6" fill="url(#' + id + 'gold)" stroke="#6b4a0c" stroke-width="1"/>' +
      '<circle cx="50" cy="90.6" r="2.6" fill="#1f6f66" stroke="#ffe9a6" stroke-width=".8"/>' +
      /* 옷깃 */
      '<path d="M39.4 51 Q50 64.4 60.6 51 L64.8 53.8 Q50 72 35.2 53.8 Z" fill="' + shade(KING_ROBE[1], -.08) + '" stroke="' + FIG_LINE + '" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<path d="M43.6 51.4 Q50 58.8 56.4 51.4 L58.6 52.8 Q50 62.6 41.4 52.8 Z" fill="#fdf6e6" stroke="#c9ab7c" stroke-width=".9"/>' +
      '<g>' +
        '<circle cx="50" cy="70.4" r="9.8" fill="url(#' + id + 'gold)" stroke="#7d1a13" stroke-width="1.3"/>' +
        '<path d="M45.6 67.4 q3.4 -3.8 5.8 .2 q2.4 4 4.4 .4 q1.4 -2.2 -1 -3.8" fill="none" stroke="#7d1a13" stroke-width="1.6" stroke-linecap="round"/>' +
        '<path d="M45 73 q2.8 -4.2 5.2 -1 q2.4 3 5 -1" fill="none" stroke="#7d1a13" stroke-width="1.3" stroke-linecap="round"/>' +
        '<circle cx="58" cy="66.4" r="1" fill="#7d1a13"/>' +
      '</g>' +
      /* 팔 — 무릎에 얹은 손 */
      '<g class="arm-rest">' +
        '<path d="M31.6 55.4 C23.6 58.4 20.4 68 21.8 80 C22.8 88 25.4 93.6 29.4 96.4" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="14.4" stroke-linecap="round"/>' +
        '<path d="M31.6 55.4 C23.6 58.4 20.4 68 21.8 80 C22.8 88 25.4 93.6 29.4 96.4" fill="none" stroke="' + FIG_LINE + '" stroke-width="15.8" stroke-linecap="round" opacity=".55"/>' +
        '<path d="M31.6 55.4 C23.6 58.4 20.4 68 21.8 80 C22.8 88 25.4 93.6 29.4 96.4" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="13.6" stroke-linecap="round"/>' +
        '<path d="M68.4 55.4 C76.4 58.4 79.6 68 78.2 80 C77.2 88 74.6 93.6 70.6 96.4" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="14.4" stroke-linecap="round"/>' +
        '<path d="M68.4 55.4 C76.4 58.4 79.6 68 78.2 80 C77.2 88 74.6 93.6 70.6 96.4" fill="none" stroke="' + FIG_LINE + '" stroke-width="15.8" stroke-linecap="round" opacity=".55"/>' +
        '<path d="M68.4 55.4 C76.4 58.4 79.6 68 78.2 80 C77.2 88 74.6 93.6 70.6 96.4" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="13.6" stroke-linecap="round"/>' +
        '<ellipse cx="30.6" cy="99.4" rx="5.6" ry="5" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
        '<ellipse cx="69.4" cy="99.4" rx="5.6" ry="5" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
      '</g>' +
    '</g>' +
    '<g class="arm-point">' +
      '<path d="M64.4 69.6 Q79 65 86.6 55.4" fill="none" stroke="' + FIG_LINE + '" stroke-width="15.4" stroke-linecap="round" opacity=".8"/>' +
      '<path d="M64.4 69.6 Q79 65 86.6 55.4" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="13.2" stroke-linecap="round"/>' +
      '<ellipse cx="89.4" cy="51.6" rx="5.4" ry="5" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
      '<path d="M92.2 49.2 L97.4 45.4" stroke="#fbd9b7" stroke-width="4.2" stroke-linecap="round"/>' +
      '<g class="point-fx">' +
        '<circle cx="94" cy="40.2" r="8.4" fill="none" stroke="#f2c94c" stroke-width="2.4"/>' +
        '<path d="M87.4 34.8 l 1 -5.4 M100 46.6 l 5.2 .8 M83.8 37.2 l -4.8 -2.6" stroke="#f2c94c" stroke-width="2.2" stroke-linecap="round"/>' +
      '</g>' +
    '</g>' +
    '<path d="M44.4 44 h11.2 v11.6 a5.6 5.6 0 0 1 -11.2 0 Z" fill="#efbf98" stroke="#c08a60" stroke-width="1"/>' +
    '<ellipse cx="50" cy="56.6" rx="12" ry="3.4" fill="rgba(80,30,6,.22)"/>' +
    hairArt(id) +
    ikseonArt(id) +
    faceArt(id, { mouth: 'smirk', beard: true, brow: 'firm' }) +
    '<g class="work-tool">' + sparkArt(78, 20, 4.4) + sparkArt(21, 16, 3.2) + '</g>' +
    '</svg>';
}

function kingSvg() { return kingStanding(); }
function kingSeatedSvg() { return kingSeated(); }

/* ============ 삼정승 — 넓은 어깨 단령 · 쌍학 흉배 · 사모 ============ */
var SD_LOOK = {
  sosin:  { robe: ['#43b8a8', '#17605c', '#0a3532'], gold: true,  prop: 'brush',  mouth: 'firm', bezel: '#f2c94c' },
  claude: { robe: ['#a688f2', '#6d28d9', '#3a1180'], gold: true,  prop: 'fan',    mouth: 'smirk', bezel: '#c4b5fd' },
  gemini: { robe: ['#7fa9f4', '#2563eb', '#123079'], gold: false, prop: 'scroll', mouth: 'o', bezel: '#93c5fd' }
};

function sdFigure(p) {
  var id = artId('sd');
  var look = SD_LOOK[(p && p.id) || 'gemini'] || SD_LOOK.gemini;
  var rb = look.robe;
  var dark = shade(rb[2], -.4);
  var robePath = 'M50 50.4 C41 50.4 32.4 52.4 29.6 57.6 C26.4 63.6 26.8 72 27.6 79 C28.4 86 28 91 27 95 L21.4 111.4 C20.2 117.4 23.4 121 29.4 121 L70.6 121 C76.6 121 79.8 117.4 78.6 111.4 L73 95 C72 91 71.6 86 72.4 79 C73.2 72 73.6 63.6 70.4 57.6 C67.6 52.4 59 50.4 50 50.4 Z';
  return svgOpen(100, 136) +
    figDefs(id, rb) +
    '<defs><clipPath id="' + id + 'rbclip"><path d="' + robePath + '"/></clipPath></defs>' +
    '<g class="body-grp">' +
      '<ellipse class="floor-sh" cx="50" cy="130.4" rx="22" ry="4.4" fill="url(#' + id + 'floor)"/>' +
      /* 다리 · 버선 · 신발 */
      '<g class="foot foot-l">' +
        '<rect x="39.4" y="97" width="7.6" height="26" rx="3.6" fill="#f6ecd8" stroke="#c9b48c" stroke-width="1"/>' +
        '<path d="M38.2 121.4 q-1.8 1.4 -1.4 3.6 q.4 2.4 3.4 2.4 h8 q2.6 0 2.6 -2.4 q0 -2.2 -1.8 -3.6 Z" fill="#1b0f06" stroke="#000" stroke-width="1.1"/>' +
      '</g>' +
      '<g class="foot foot-r">' +
        '<rect x="53" y="97" width="7.6" height="26" rx="3.6" fill="#f6ecd8" stroke="#c9b48c" stroke-width="1"/>' +
        '<path d="M51.8 121.4 q-1.8 1.4 -1.4 3.6 q.4 2.4 3.4 2.4 h8 q2.6 0 2.6 -2.4 q0 -2.2 -1.8 -3.6 Z" fill="#1b0f06" stroke="#000" stroke-width="1.1"/>' +
      '</g>' +
      /* 단령 몸통 */
      '<path d="' + robePath + '" fill="url(#' + id + 'robe)" stroke="' + FIG_LINE + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<g clip-path="url(#' + id + 'rbclip)">' +
        '<path d="M61 51.6 C67 53.6 71 57 72 63 C73 70 73 76 72.4 82 C72 88 72.4 93 73 96 L78.6 112 C79.8 117 77 120.4 71.8 120.4 L66 120.4 C70 117 70.6 112 69.4 106 L64 87 C62.6 80 62.6 69 62.4 60 Z" fill="rgba(4,10,18,.3)"/>' +
        '<path d="' + robePath + '" fill="none"/>' +
        '<g stroke="rgba(0,0,0,.26)" stroke-width="1.7" fill="none" stroke-linecap="round">' +
          '<path d="M32.6 86 Q34.6 98 32.8 108"/>' +
          '<path d="M42 92 Q40.6 104 42.2 116"/>' +
          '<path d="M58 92 Q59.4 104 57.8 116"/>' +
          '<path d="M67.4 86 Q65.4 98 67.2 108"/>' +
        '</g>' +
        '<g stroke="rgba(255,255,255,.2)" stroke-width="2" fill="none" stroke-linecap="round">' +
          '<path d="M37 60 Q33.6 70 34.2 82"/>' +
          '<path d="M45 94 Q44.4 102 45.4 110"/>' +
        '</g>' +
        hyungbaeArt(id) +
      '</g>' +
      '<path d="M33.4 55.4 C30.2 61 30.4 70 31 78" fill="none" stroke="rgba(255,255,255,.36)" stroke-width="1.8" stroke-linecap="round"/>' +
      /* 목판깃 */
      '<path d="M40 51.4 Q50 64 60 51.4 L63.8 54 Q50 70.4 36.2 54 Z" fill="#fbf5e4" stroke="' + FIG_LINE + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M42.4 54.6 Q50 62.4 57.6 54.6 L58.8 55.6 Q50 64.6 41.2 55.6 Z" fill="' + shade(rb[2], .28) + '" opacity=".45"/>' +
      /* 세조대 */
      '<path d="M26.8 86.6 Q50 91.4 73.2 86.6 L74 94.4 Q50 99.6 26 94.4 Z" fill="#132238" stroke="' + FIG_LINE + '" stroke-width="1.4"/>' +
      '<path d="M27 87.4 Q50 92.2 73 87.4" fill="none" stroke="#c9a227" stroke-width="1" opacity=".8"/>' +
      '<path d="M26.2 93.6 Q50 98.8 73.8 93.6" fill="none" stroke="#c9a227" stroke-width="1" opacity=".7"/>' +
      '<rect x="43.6" y="86.4" width="12.8" height="8.6" rx="2.2" fill="url(#' + id + 'gold)" stroke="#5c4210" stroke-width=".9"/>' +
      '<rect x="46.2" y="88.6" width="7.6" height="4.2" rx="1" fill="#1b2a3d"/>' +
      /* 소매 (쉬는 자세) */
      '<g class="arm-rest">' +
        '<path d="M31.8 54.6 C24.6 57.4 21.4 66 20.4 76.6 C19.6 86 19.8 94.4 21 99.4 C21.8 103.4 25.4 105 29.2 103.2 C33 101.4 33.8 97.6 33.8 92.4 C33.8 81.6 36 62.4 39.2 55.2 Z" fill="url(#' + id + 'sleeve)" stroke="' + FIG_LINE + '" stroke-width="2"/>' +
        '<path d="M68.2 54.6 C75.4 57.4 78.6 66 79.6 76.6 C80.4 86 80.2 94.4 79 99.4 C78.2 103.4 74.6 105 70.8 103.2 C67 101.4 66.2 97.6 66.2 92.4 C66.2 81.6 64 62.4 60.8 55.2 Z" fill="url(#' + id + 'sleeve)" stroke="' + FIG_LINE + '" stroke-width="2"/>' +
        '<path d="M25.6 64 Q23 82 24.2 98" fill="none" stroke="rgba(255,255,255,.24)" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M74.4 64 Q77 82 75.8 98" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="2" stroke-linecap="round"/>' +
        '<ellipse cx="27.2" cy="100" rx="5" ry="4.6" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
        '<ellipse cx="72.8" cy="100" rx="5" ry="4.6" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
        sdPropArt(look.prop) +
      '</g>' +
      /* 목 · 머리 */
      '<path d="M44.6 44 h10.8 v11.4 a5.4 5.4 0 0 1 -10.8 0 Z" fill="#efbf98" stroke="#c08a60" stroke-width="1"/>' +
      '<ellipse cx="50" cy="56.2" rx="11.6" ry="3.2" fill="rgba(80,30,6,.2)"/>' +
      hairArt(id) +
      samoArt(id, look.gold) +
      faceArt(id, { mouth: look.mouth, brow: 'firm' }) +
      /* 지시하는 팔 */
      '<g class="arm-point">' +
        '<path d="M64.6 70 Q78 66.4 85.8 55.8" fill="none" stroke="' + FIG_LINE + '" stroke-width="15.4" stroke-linecap="round" opacity=".75"/>' +
        '<path d="M64.6 70 Q78 66.4 85.8 55.8" fill="none" stroke="url(#' + id + 'sleeve)" stroke-width="13.2" stroke-linecap="round"/>' +
        '<ellipse cx="88.8" cy="52" rx="5.4" ry="5" fill="url(#' + id + 'skin)" stroke="#b8845c" stroke-width="1.1"/>' +
        '<path d="M91.6 49.6 L96.8 45.8" stroke="#fbd9b7" stroke-width="4.2" stroke-linecap="round"/>' +
        '<g class="point-fx">' +
          '<circle cx="93.4" cy="40.6" r="8.4" fill="none" stroke="#f2c94c" stroke-width="2.4"/>' +
          '<path d="M86.8 35.2 l 1 -5.4 M99.4 47 l 5.2 .8 M83.2 37.6 l -4.8 -2.6" stroke="#f2c94c" stroke-width="2.2" stroke-linecap="round"/>' +
        '</g>' +
      '</g>' +
    '</g>' +
    '<g class="work-tool">' + sparkArt(80, 20, 4.2) + sparkArt(20, 26, 3.4) + '</g>' +
    '</svg>';
}

function sosinSvg(p) { return sdFigure({ id: 'sosin' }); }
function pickleSvg(p) { return sdFigure(p || { id: 'gemini' }); }

function figureSvg(p) {
  if (!p) return '';
  if (p.id === 'master') return kingSvg();
  if (p.id === 'sosin') return sosinSvg(p);
  return pickleSvg(p);
}

var FIG_SEAT = null;
function figureSeatCached() {
  if (!FIG_SEAT) FIG_SEAT = { sig: 'king-seat', svg: kingSeatedSvg() };
  return FIG_SEAT;
}

var FIG_CACHE = {};
function figureCached(p) {
  if (!p) return { sig: '', svg: '' };
  var sig = p.id + '|' + (p.color || '') + '|' + (p.mark || '');
  if (!FIG_CACHE[sig]) FIG_CACHE[sig] = { sig: sig, svg: figureSvg(p) };
  return FIG_CACHE[sig];
}

/* =====================================================================
   어전 무대 · 자율 배회 엔진
   ===================================================================== */
var Stage = (function () {
  var root = null, layer = null;
  var W = 0, H = 0;
  var actors = {};
  var lastT = 0, raf = null;
  var reduce = false;
  /* ---- 45도 쿼터뷰 방 좌표계 ----
     마루는 plan(바닥 평면) u·w 두 축으로 깔리고, 화면에는 마름모로 투영된다.
     AX·AY = 마루 뒤 모서리, BW = 가로 반지름, BD = 세로 반지름(부감 압축). */
  var ART_W = 1200, ART_H = 700;
  /* 어전 배경(assets/ejeon-room.jpg)의 단상 앞마루에 맞춘 좌표계.
     AX·AY = 마루 뒤 모서리(단상 계단 바로 앞), BW = 가로 반지름, BD = 부감 압축 */
  var AX = 600, AY = 470, BW = 520, BD = 130;
  var CHAR_H = 158;                                  // 캐릭터 키(그림 단위)
  var SEAT = { x: 614, y: 386 };                     // 어좌 착석 기준점(그림 좌표)
  var SEAT_FRAC = 0.833;
  var STAND_SPOT = { x: 0.442, y: 0.442 };           // 어좌 앞(계단 아래) 섬 자리
  var DAIS_LIMIT = 0.38;                             // 단상 앞 경계(plan)
  var PROPS = [];                                    // 밟고 지나가지 못할 소품(배경에 포함)
  var ZONES = {
    throne:      { x: [0.40, 0.54], y: [0.40, 0.54] },
    secretariat: { x: [0.40, 0.60], y: [0.58, 0.80] },
    hall:        { x: [0.58, 0.80], y: [0.40, 0.60] },
    library:     { x: [0.62, 0.84], y: [0.62, 0.84] }
  };
  var LINES = {
    master: ['으음…', '어명을 살펴보자', '차 한 잔 오너라', '누구 없느냐?', '허허, 좋구나', '오늘도 바쁘도다'],
    working: ['열일 중이옵니다', '어명 살피는 중…', '곧 올리겠사옵니다', '잠시만 기다리시옵소서'],
    idle: ['전하, 부르셨사옵니까?', '차 한 잔 하시지요', '네, 들었사옵니다', '오늘도 평안하시옵니까'],
    order: ['여봐라!', '이 일을 처리하거라!', '네가 맡거라!', '어명이니라!'],
    obey: ['네, 전하!', '명을 받들겠사옵니다', '즉시 하겠사옵니다', '분부대로 하겠사옵니다']
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function measure() {
    if (!root) return;
    W = root.clientWidth || 0;
    H = root.clientHeight || 0;
  }

  /* 무대 그림 좌표 → 화면 좌표 (preserveAspectRatio xMidYMid slice) */
  function fit() {
    var sc = (W && H) ? Math.max(W / ART_W, H / ART_H) : 1;
    if (!sc) sc = 1;
    return { sc: sc, ox: (W - ART_W * sc) / 2, oy: (H - ART_H * sc) / 2 };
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
  /* plan(u,w) → 그림 좌표 */
  function floorArt(u, w) {
    return { x: AX + BW * (u - w), y: AY + BD * (u + w) };
  }

  function baseHeight() {
    var f = fit();
    /* 좁은 화면에서는 인물이 너무 작아지지 않게 살짝 키운다 */
    var boost = (W && W < 640) ? 1.12 : 1.06;
    return Math.max(18, CHAR_H * f.sc * boost);
  }

  /* 캐릭터 몸 너비만큼 마루 가장자리에서 띄운다 */
  function floorMargin() {
    var half = baseHeight() * 0.76 / 2 + 4;
    return clamp(half / (BW * fit().sc), 0.045, 0.15);
  }

  /* 마름모 마루 안쪽 + 단상·소품 회피 + 화면에 보이는 영역 안으로 */
  function floorLimits(m) {
    var f = fit();
    var v = visibleArt();
    var base = baseHeight();
    var halfArt = (base * 0.76 * 1.12 / 2 + 8) / f.sc;      /* 화면 px → 그림 단위(가장 큰 몸 너비 기준) */
    var headArt = (base * 1.05) / f.sc;
    var dMin = (v.x0 + halfArt - AX) / BW;
    var dMax = (v.x1 - halfArt - AX) / BW;
    var sMin = Math.max((v.y0 + headArt - AY) / BD, 2 * m);
    var sMax = Math.min((v.y1 - 8 - AY) / BD, 2 - 2 * m);
    if (dMin > dMax) { var c = (dMin + dMax) / 2; dMin = dMax = c; }
    if (sMin > sMax) { var c2 = (sMin + sMax) / 2; sMin = sMax = c2; }
    return { dMin: dMin, dMax: dMax, sMin: sMin, sMax: sMax };
  }

  function clampFloor(u, w) {
    var m = floorMargin();
    var lim = floorLimits(m);
    var s = clamp(u + w, lim.sMin, lim.sMax);
    /* 주어진 s 에서 u,w 를 마루 안쪽으로 두는 (u-w) 의 실제 범위 */
    var dLo = Math.max(lim.dMin, 2 * m - s, s - 2 * (1 - m));
    var dHi = Math.min(lim.dMax, 2 * (1 - m) - s, s - 2 * m);
    if (dLo > dHi) { var dc = (dLo + dHi) / 2; dLo = dHi = dc; }
    var d = clamp(u - w, dLo, dHi);
    var uu = (s + d) / 2, ww = (s - d) / 2;
    if (uu < DAIS_LIMIT && ww < DAIS_LIMIT) {
      if (DAIS_LIMIT - uu < DAIS_LIMIT - ww) uu = DAIS_LIMIT; else ww = DAIS_LIMIT;
    }
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < PROPS.length; i++) {
        var p = PROPS[i];
        var du = uu - p.u, dw = ww - p.w;
        var dd = Math.sqrt(du * du + dw * dw);
        if (dd < p.r) {
          if (dd < 0.0001) { du = 0; dw = 1; dd = 1; }
          uu = p.u + du / dd * p.r;
          ww = p.w + dw / dd * p.r;
        }
      }
      /* 소품을 피해 밀린 뒤에도 보이는 마루 안으로 */
      s = clamp(uu + ww, lim.sMin, lim.sMax);
      dLo = Math.max(lim.dMin, 2 * m - s, s - 2 * (1 - m));
      dHi = Math.min(lim.dMax, 2 * (1 - m) - s, s - 2 * m);
      if (dLo > dHi) { var dc2 = (dLo + dHi) / 2; dLo = dHi = dc2; }
      d = clamp(uu - ww, dLo, dHi);
      uu = (s + d) / 2; ww = (s - d) / 2;
    }
    return { u: uu, w: ww };
  }

  function boot() {
    root = document.getElementById('palace');
    layer = document.getElementById('stageActors');
    if (!root || !layer) return;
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
    if (ob) ob.addEventListener('click', function (e) { e.stopPropagation(); command(null); });
    var tb = document.getElementById('throneBtn');
    if (tb) tb.addEventListener('click', function (e) { e.stopPropagation(); toThrone(); });
    lastT = nowMs();
    raf = requestAnimationFrame(tick);
  }

  function create(d) {
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'actor' + (d.id === 'master' ? ' master seated' : '');
    el.setAttribute('data-actor', d.id);
    el.innerHTML =
      '<span class="shadow"></span>' +
      '<span class="body">' +
        '<span class="fig fig-stand">' + d.svg + '</span>' +
        (d.svgSeat ? '<span class="fig fig-seat">' + d.svgSeat + '</span>' : '') +
        '<span class="bubble"></span>' +
        '<span class="bubble task"></span>' +
      '</span>' +
      '<span class="name-tag"><i class="dot"></i><b>' + esc(d.name) + '</b></span>';
    layer.appendChild(el);
    var z = ZONES[d.room] || ZONES.hall;
    var bestX = 0, bestY = 0, bestD = -1;
    for (var gi = 0; gi < 8; gi++) {
      var gsp = pickSpot(d.room);
      var gx = gsp.x, gy = gsp.y;
      var gd = 9;
      for (var oid2 in actors) {
        if (actors[oid2].seated) continue;
        var od = Math.abs(actors[oid2].x - gx) + Math.abs(actors[oid2].y - gy) * 0.35;
        if (od < gd) gd = od;
      }
      if (gd > bestD) { bestD = gd; bestX = gx; bestY = gy; }
    }
    var a = {
      id: d.id, name: d.name, status: d.status, room: d.room,
      seated: d.id === 'master', wantSeat: false, pointing: false,
      post: d.post || null,
      x: bestX,
      y: bestY,
      tx: 0, ty: 0, face: 1,
      walking: false, jumpT: 0, jumpDur: 0.6, jumpY: 0,
      next: nowMs() + 900 + Math.random() * 2200,
      returnAt: 0, bubUntil: 0,
      blinkAt: nowMs() + 500 + Math.random() * 2000, blinkUntil: 0, blinkOn: false,
      h: 0, w: 0, sig: d.sig, sigSeat: d.svgSeat ? 'seat' : '', el: el,
      body: el.querySelector('.body'),
      bubble: el.querySelector('.bubble'),
      taskBubble: el.querySelector('.bubble.task'),
      taskText: '',
      shadow: el.querySelector('.shadow'),
      dot: el.querySelector('.name-tag .dot'),
      nameEl: el.querySelector('.name-tag b'),
      eyesList: [],
      pointTimer: null
    };
    if (a.seated) { a.x = STAND_SPOT.x; a.y = STAND_SPOT.y; }
    /* 정승은 어좌 앞 제자리(post)에 서서 시작한다 */
    if (a.post) { a.x = a.post.u; a.y = a.post.w; }
    a.tx = a.x; a.ty = a.y;
    setEyes(a);
    if (!a.seated) { var p0 = clampFloor(a.x, a.y); a.x = p0.u; a.y = p0.w; a.tx = a.x; a.ty = a.y; }
    setTask(a, d.task);
    return a;
  }

  function setEyes(a) {
    a.eyesList = Array.prototype.slice.call(a.el.querySelectorAll('.eyes'));
    a.blinkOn = false;
    a.eyesList.forEach(function (e) { e.style.transform = ''; });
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
      }
      a.status = d.status;
      if (d.post && (!a.post || a.post.u !== d.post.u || a.post.w !== d.post.w)) a.post = d.post;
      /* 집무 중인 신하 머리 위에 지금 하는 일을 늘 띄워 둔다 */
      setTask(a, d.task);
      if (a.room !== d.room) {
        a.room = d.room;
        if (!a.walking && !a.seated && d.id !== 'master') wanderOn(a);
      }
      if (a.sig !== d.sig) {
        a.sig = d.sig;
        var stand = a.el.querySelector('.fig-stand');
        if (stand) stand.innerHTML = d.svg;
        setEyes(a);
      }
      a.el.setAttribute('aria-label', d.name + ' · ' + (a.seated ? '어좌에 앉음' : statusLabel(d.status)));
      a.el.title = d.name + ' · ' + (a.seated ? '어좌에 앉음' : statusLabel(d.status));
    });
    Object.keys(actors).forEach(function (id) {
      if (!seen[id]) {
        var el = actors[id].el;
        if (el && el.parentNode) el.parentNode.removeChild(el);
        delete actors[id];
      }
    });
  }

  function goTo(a, x, y) {
    var p = clampFloor(x, y);
    a.tx = p.u;
    a.ty = p.w;
    a.walking = true;
  }

  function pickSpot(room) {
    var z = ZONES[room] || ZONES.hall;
    var tx = z.x[0] + Math.random() * (z.x[1] - z.x[0]);
    var ty = z.y[0] + Math.random() * (z.y[1] - z.y[0]);
    /* 전포(어좌 앞 길)는 비워 두어 전하가 가리지 않게 — 피클은 길 양옆으로 */
    var band = 0.19;
    if (Math.abs(tx - ty) < band) {
      var extra = Math.random() * 0.12;
      if (tx >= ty) tx = ty + band + extra; else ty = tx + band + extra;
    }
    var p = clampFloor(tx, ty);
    return { x: p.u, y: p.w };
  }

  function wanderOn(a) {
    /* 여러 후보 중 다른 이들과 가장 떨어진 자리로 */
    var best = null, bestD = -1;
    for (var i = 0; i < 4; i++) {
      var sp = pickSpot(a.room);
      var d = 9;
      for (var oid in actors) {
        if (oid === a.id) continue;
        var o = actors[oid];
        if (o.seated) continue;
        var dd = Math.abs(o.x - sp.x) + Math.abs(o.y - sp.y) * 0.4;
        if (dd < d) d = dd;
      }
      if (d > bestD) { bestD = d; best = sp; }
    }
    goTo(a, best.x, best.y);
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

  /* 손가락 지시 */
  function command(targetId, line, ms) {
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
    if (a.seated) a.face = target.x < 0.5 ? -1 : 1;
    else a.face = target.x < a.x ? -1 : 1;
    setTimeout(function () {
      if (!actors[target.id]) return;
      startJump(target, true);
      target.face = (a.seated ? 0.5 : a.x) < target.x ? -1 : 1;
      say(target, pick(LINES.obey), 1900, true);
    }, 300);
  }

  /* 전하 지시: 어명 내용을 전하 머리 위 말풍선에 띄운다 */
  function order(text, targetId) {
    var a = actors.master;
    if (!a) return;
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length > 26) t = t.slice(0, 26) + '…';
    command(targetId || 'sosin', '\uD83D\uDCDC ' + t, 6200);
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
    if (id === 'master') { command(null); return; }
    var a = actors[id];
    if (!a) return;
    var nm = a.name || '그대';
    command(id, pick([nm + ', 이리 오너라!', nm + ', 네가 맡거라!', '여봐라, ' + nm + '!']));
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
    var du = (gx - AX) / BW, dv = (gy - AY) / BD;
    var np = clampFloor((du + dv) / 2, (dv - du) / 2);
    ripple(e.clientX - r.left, e.clientY - r.top);
    var a = actors.master;
    if (!a) return;
    if (a.seated) {
      a.seated = false;
      a.el.classList.remove('seated');
      a.x = STAND_SPOT.x; a.y = STAND_SPOT.y;
    }
    a.face = np.u < a.x ? -1 : 1;
    goTo(a, np.u, np.w);
    a.returnAt = nowMs() + 9000;
  }

  function kingGoTo(roomId) {
    var a = actors.master;
    if (!a || a.seated) return;
    var z = ZONES[roomId] || ZONES.hall;
    goTo(a, (z.x[0] + z.x[1]) / 2, (z.y[0] + z.y[1]) / 2);
  }

  function step(a, t, dt) {
    /* 깜박임 */
    if (a.eyesList.length) {
      if (a.blinkOn) {
        if (t > a.blinkUntil) {
          a.eyesList.forEach(function (e) { e.style.transform = ''; });
          a.blinkOn = false;
          a.blinkAt = t + 2400 + Math.random() * 3600;
        }
      } else if (t > a.blinkAt) {
        a.eyesList.forEach(function (e) { e.style.transform = 'scaleY(.1)'; });
        a.blinkOn = true;
        a.blinkUntil = t + 120;
      }
    }

    /* 걷기 */
    if (a.walking) {
      var dx = a.tx - a.x, dy = a.ty - a.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var sp = (a.id === 'master' ? 0.42 : 0.20) * dt;
      if (dist <= sp || dist < 0.0035) {
        a.x = a.tx; a.y = a.ty; a.walking = false;
        if (a.wantSeat) { seatNow(a); }
        a.next = t + 900 + Math.random() * 2800;
      } else {
        a.x += dx / dist * sp;
        a.y += dy / dist * sp;
        if (Math.abs(dx) > 0.004) a.face = dx < 0 ? -1 : 1;
      }
    }

    /* 서로 겹치지 않게 (앉은 전하는 제외) — 화면 좌표로 재고 마루 안쪽으로 밀어낸다 */
    if (!a.seated) {
      for (var oid in actors) {
        if (oid === a.id) continue;
        var o = actors[oid];
        if (o.seated) continue;
        /* 제자리에 시립한 정승끼리는 미리 잡아 둔 간격을 지킨다 */
        if (a.post && o.post) continue;
        var du2 = a.x - o.x, dw2 = a.y - o.y;
        var sx = BW * (du2 - dw2);
        var sy = BD * (du2 + dw2);
        /* 인물 크기에 맞춘 간격 — 화면이 좁아도 앞뒤로 갈라서게 */
        var sepX = Math.max(104, (a.w || 90) * 1.06);
        var sepY = Math.max(86, (a.h || 120) * 0.66);
        if (Math.abs(sy) > sepY * 1.3 || Math.abs(sx) > sepX * 1.45) continue;
        var kk = a.walking ? 0.32 : 1.0;
        if (Math.abs(sx) < sepX) {
          var push = ((sepX - Math.abs(sx)) / BW) * kk * dt;
          a.x += (sx >= 0 ? 1 : -1) * push;
          a.y -= (sx >= 0 ? 1 : -1) * push;
        }
        if (Math.abs(sy) < sepY) {
          var pushY = ((sepY - Math.abs(sy)) / BD) * kk * 1.25 * dt;
          a.x += (sy >= 0 ? 1 : -1) * pushY;
          a.y += (sy >= 0 ? 1 : -1) * pushY;
        }
      }
      var pc = clampFloor(a.x, a.y);
      a.x = pc.u; a.y = pc.w;
    }

    /* 전하가 지나가 밀려도 제 호위 자리로 돌아온다 (전하가 바로 옆에 있으면 조용히 기다린다) */
    if (a.post && !a.walking && !a.jumpT) {
      var pdu = a.x - a.post.u, pdw = a.y - a.post.w;
      if (Math.sqrt(pdu * pdu + pdw * pdw) > 0.30) {
        var crowd = false;
        for (var cid in actors) {
          var co = actors[cid];
          if (co === a || co.seated || co.post) continue;
          if (Math.abs(co.x - a.post.u) + Math.abs(co.y - a.post.w) < 0.40) { crowd = true; break; }
        }
        if (!crowd) goTo(a, a.post.u, a.post.w);
      }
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

    /* 자율 행동 */
    if (!a.walking && a.jumpT === 0 && !reduce && t > a.next) {
      if (a.id === 'master') {
        var rm = Math.random();
        if (rm < 0.5) {
          say(a, pick(LINES.master), 2300);
          a.next = t + 8000 + Math.random() * 7000;
        } else if (rm < 0.72) {
          command(null);
          a.next = t + 14000 + Math.random() * 9000;
        } else {
          a.next = t + 6000 + Math.random() * 6000;
        }
      } else {
        var r = Math.random();
        if (a.post) {
          /* 어좌 앞 시립 — 제자리에서 발만 조금 옮기고 좌우를 살핀다 */
          if (r < 0.20) {
            goTo(a, a.post.u + (Math.random() - 0.5) * 0.035, a.post.w + (Math.random() - 0.5) * 0.035);
            a.next = t + 2600 + Math.random() * 1200;
          } else if (r < 0.34) {
            startJump(a);
            a.next = t + 1900 + Math.random() * 2200;
          } else if (r < 0.54) {
            if (a.status === 'working') say(a, pick(LINES.working), 2400);
            else say(a, pick(LINES.idle), 2400);
            a.next = t + 9000 + Math.random() * 7000;
          } else {
            a.face = Math.random() < 0.5 ? -1 : 1;
            a.next = t + 2600 + Math.random() * 3200;
          }
        } else if (r < 0.5) {
          wanderOn(a);
          a.next = t + 2000;
        } else if (r < 0.64) {
          startJump(a);
          a.next = t + 1500 + Math.random() * 1800;
        } else if (r < 0.8) {
          if (a.status === 'working') say(a, pick(LINES.working), 2400);
          else say(a, pick(LINES.idle), 2400);
          a.next = t + 8000 + Math.random() * 7000;
        } else {
          a.face = Math.random() < 0.5 ? -1 : 1;
          a.next = t + 1600 + Math.random() * 2600;
        }
      }
    }
  }

  function draw(a) {
    var el = a.el;
    if (a.seated) {
      var ap = artPoint(SEAT.x, SEAT.y);
      var h = baseHeight() * 0.92;
      var w = h * 0.76;
      a.h = h; a.w = w;
      a._cx = ap.x;
      if (!a._h || Math.abs(a._h - h) > 0.4) {
        el.style.width = w.toFixed(1) + 'px';
        el.style.height = h.toFixed(1) + 'px';
        a._h = h;
      }
      el.style.transform = 'translate3d(' + (ap.x - w / 2).toFixed(1) + 'px,' + (ap.y - h * SEAT_FRAC).toFixed(1) + 'px,0)';
      el.style.zIndex = '96';
      a.body.style.transform = 'none';
      a.shadow.style.opacity = '0';
    } else {
      var depth = (a.x + a.y) / 2;              // 0 = 뒤(어좌) · 1 = 앞
      var s = 0.78 + 0.34 * depth;
      var base = baseHeight();
      var hh = Math.max(26, base * s);
      var ww = hh * 0.76;
      var fa = floorArt(a.x, a.y);
      var fp = artPoint(fa.x, fa.y);
      var px = fp.x;
      var py = fp.y;
      a.h = hh; a.w = ww;
      a._cx = px;
      if (!a._h || Math.abs(a._h - hh) > 0.4) {
        el.style.width = ww.toFixed(1) + 'px';
        el.style.height = hh.toFixed(1) + 'px';
        a._h = hh;
      }
      el.style.transform = 'translate3d(' + (px - ww / 2).toFixed(1) + 'px,' + (py - hh).toFixed(1) + 'px,0)';
      el.style.zIndex = String(100 + Math.round(depth * 200));
      a.body.style.transform = 'translateY(' + (-a.jumpY).toFixed(1) + 'px)';
      var k = Math.max(0.32, 1 - a.jumpY / (hh * 1.45));
      a.shadow.style.transform = 'translate(-50%,50%) scale(' + k.toFixed(3) + ')';
      a.shadow.style.opacity = (0.58 * Math.max(0.25, 1 - a.jumpY / (hh * 1.7))).toFixed(3);
    }

    if (a._face !== a.face) { a._face = a.face; el.style.setProperty('--face', a.face); }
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
    if (a._seated !== a.seated) {
      el.classList.toggle('seated', a.seated);
      a._seated = a.seated;
      el.setAttribute('aria-label', a.name + ' · ' + (a.seated ? '어좌에 앉음' : statusLabel(a.status)));
    }
    var working = a.status === 'working' && !a.seated;
    if (a._work !== working) { el.classList.toggle('working', working); a._work = working; }
    if (a._status !== a.status) {
      a._status = a.status;
      if (a.dot) a.dot.className = 'dot ' + (a.status || 'idle');
    }
    var idle = !a.walking && !working;
    if (a._idle !== idle) { el.classList.toggle('idle', idle); a._idle = idle; }
    if (a.id === 'master' && !a._master) { el.classList.add('master'); a._master = true; }
  }

  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (!W || !H) measure();
    var dt = lastT ? Math.min(0.05, Math.max(0, (t - lastT) / 1000)) : 0.016;
    lastT = t;
    for (var id in actors) {
      step(actors[id], t, dt);
      draw(actors[id]);
    }
  }

  return {
    boot: boot,
    measure: measure,
    sync: sync,
    kingGoTo: kingGoTo,
    react: react,
    say: say,
    sayTo: function (id, text, ms, multi) { say(actors[id], text, ms, true, multi); },
    command: command,
    order: order,
    done: done,
    toThrone: toThrone
  };
})();

/* ------------------------------ 화면 ------------------------------ */

const App = (function () {
  let state = { chat: {}, board: {}, memos: {}, pickles: {}, tokens: {} };
  let mode = 'local';
  let active = loadActive();
  let aiBusy = {};
  let chatPinned = true;

  function boot() {
    migrateAI();
    Stage.boot();
    bindGlobal();
    bindPanel();
    bindSettings();

    const saved = loadCfg();
    Store.subscribe(function (s, m) { state = s; mode = m; render(); });
    if (saved && saved.url) {
      Store.connect(saved).catch(function () {
        Store.useLocal();
        toast('실시간 DB에 닿지 못했습니다. 한지 모드로 시작합니다.');
      });
    } else {
      /* 저장값 없음 → 기본 실시간 DB로 자동 연결, 전하가 '한지 모드로'를 저장했으면(url:'') 한지 모드 */
      Store.useLocal();
    }
    clock();
    setInterval(clock, 15000);
    window.addEventListener('office-error', function (e) { toast(e.detail); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeSettings();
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
      return state.pickles[d.id] || d;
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
    return Object.keys(state.board).map(function (k) { return state.board[k]; })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }
  function memoList() {
    return Object.keys(state.memos).map(function (k) { return state.memos[k]; })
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
    const king = figureCached({ id: 'master' });
    const seat = figureSeatCached();
    const list = [{
      id: 'master',
      name: '현수 전하',
      status: active === 'throne' ? 'working' : 'idle',
      room: active === 'throne' ? 'throne' : 'hall',
      sig: king.sig,
      svg: king.svg,
      svgSeat: seat.svg
    }];
    pickles().forEach(function (p) {
      const fig = figureCached(p);
      const def = PICKLE_DEFAULT_MAP[p.id] || {};
      list.push({
        id: p.id,
        name: p.name,
        status: p.status || 'idle',
        room: ROOM_MAP[p.home] ? p.home : 'hall',
        sig: fig.sig,
        svg: fig.svg,
        post: def.post || null,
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
    if (id === 'secretariat') return pickles().filter(function (p) { return p.status === 'working'; }).length;
    if (id === 'hall') return chatList().length;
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
    if (active === 'hall') renderChat();
    if (active === 'throne') renderDesk();
    if (active === 'secretariat') renderRoster();
    if (active === 'library') renderLibrary();
  }

  /* --- 서식(템플릿) --- */
  function hallHint() {
    const g = hasKey('gemini'), c = hasKey('claude');
    if (g && c) return '⚑ AI 비서가 켜져 있으면 우의정 제미나이가 답합니다. @클로드 · @제미나이 · @삼정승 으로 부를 수 있습니다.';
    if (g) return '⚑ AI 비서가 켜져 있으면 우의정 제미나이가 답합니다. @제미나이로 부를 수 있습니다 — 좌의정 클로드는 ⚙️ 설정에서 열쇠를 넣으면 합류합니다.';
    if (c) return '⚑ AI 비서가 켜져 있으면 좌의정 클로드가 답합니다. @클로드로 부를 수 있습니다 — 우의정 제미나이는 ⚙️ 설정에서 열쇠를 넣으면 합류합니다.';
    return 'AI 열쇠가 없습니다 — ⚙️ 설정 → AI 비서에 제미나이 또는 클로드 키를 넣으면 정승이 답합니다. ‘@’로 시작해도 됩니다.';
  }

  function template(id) {
    if (id === 'hall') {
      const aiOn = aiToggleDefault();
      return '' +
        '<div class="chat-wrap">' +
        '<div class="chat-list" id="chatList"></div>' +
        '<form class="composer" id="chatForm" autocomplete="off">' +
        '<input id="chatInput" type="text" maxlength="1000" placeholder="대청마루에 말씀을 올리시오… (@클로드 · @제미나이 · @삼정승)">' +
        '<button type="button" class="chip' + (aiOn ? ' on' : '') + '" id="aiToggle" aria-pressed="' + (aiOn ? 'true' : 'false') + '">⚑ AI 비서</button>' +
        '<button type="submit" class="btn btn-primary">올리기</button>' +
        '</form>' +
        '<p class="hint" id="hallHint">' + hallHint() + '</p>' +
        '</div>';
    }
    if (id === 'throne') {
      return '' +
        '<div class="desk">' +
        '<form class="composer" id="orderForm" autocomplete="off">' +
        '<input id="orderInput" type="text" maxlength="200" placeholder="예) 12월 고객 상담 카드 정리하여 올리라">' +
        '<button type="submit" class="btn btn-primary">어명 내리기</button>' +
        '</form>' +
        '<div id="orderReply"></div>' +
        '<div class="stats" id="deskStats"></div>' +
        '<h3 class="sec-title">근래의 어명</h3>' +
        '<ul class="slips" id="orderList"></ul>' +
        '</div>';
    }
    if (id === 'secretariat') {
      return '' +
        '<div class="staff-wrap">' +
        '<p class="hint">이름을 눌러 고치고, 상태를 눌러 집무/대기로 바꾸시오. 토큰은 AI 전용 페이지 주소에 쓰입니다.</p>' +
        '<div class="roster" id="roster"></div>' +
        '</div>';
    }
    return '' +
      '<div class="library">' +
      '<form class="composer" id="taskForm" autocomplete="off">' +
      '<input id="taskTitle" type="text" maxlength="200" placeholder="새 작업을 적으시오">' +
      '<select id="taskOwner" class="owner-select"></select>' +
      '<button type="submit" class="btn btn-primary">보드에 올리기</button>' +
      '</form>' +
      '<h3 class="sec-title">어명 작업 보드</h3>' +
      '<ul class="slips" id="boardList"></ul>' +
      '<h3 class="sec-title">서고 메모</h3>' +
      '<form class="composer" id="memoForm" autocomplete="off">' +
      '<input id="memoInput" type="text" maxlength="300" placeholder="짧은 메모를 남기시오">' +
      '<button type="submit" class="btn">기록</button>' +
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

  /* ‘@호칭 본문’ 을 호칭과 본문으로 가른다 */
  function parseChatInput(raw) {
    const s = String(raw || '').trim();
    if (s.charAt(0) !== '@') return { text: s, targets: null };
    const body = s.slice(1).trim();
    const m = body.match(/^([^\s,]+)\s*([\s\S]*)$/);
    if (!m) return { text: body, targets: null };
    const hit = AI_MENTIONS[m[1].replace(/[.,:;·]+$/, '').toLowerCase()];
    if (!hit) return { text: body, targets: null };
    return { text: m[2].replace(/^[\s,.:;·]+/, '').trim(), targets: hit.slice() };
  }

  function seatLabel(seat) { return AI_SEATS[seat] ? AI_SEATS[seat].name : seat; }

  async function sendChat(raw, aiOn) {
    const display = String(raw || '').trim();
    if (!display) return;
    const parsed = parseChatInput(display);
    Store.addChat({ who: 'master', text: display });

    let targets = parsed.targets;
    if (targets && targets.length === 1 && targets[0] === 'sosin') {
      toast('영의정 소신은 전하 곁에서 직접 아뢰옵니다 — AI 회신은 @제미나이 · @클로드 · @삼정승으로 부르시오');
      renderChat();
      return;
    }
    if (!targets) {
      if (!aiOn) { renderChat(); return; }
      const one = pickResponder();
      targets = one ? [one] : [];
    }
    if (!targets.length) {
      toast('AI 열쇠가 없습니다 — ⚙️ 설정 → AI 비서에 제미나이 또는 클로드 키를 넣으시오');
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
      toast('어명은 내려졌습니다 — ⚙️ 설정 → AI 비서에 제미나이 또는 클로드 열쇠를 넣으면 정승이 바로 대답합니다');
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

  /* --- 비서실 --- */
  function renderRoster() {
    const box = $('#roster');
    if (!box) return;
    if (document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('staff-name-input')) {
      /* 이름 고치는 중에는 목록을 새로 그리지 않는다 */
      return;
    }
    box.innerHTML = pickles().map(function (p) {
      const tok = state.tokens[p.id] ? state.tokens[p.id].token : '—';
      const home = ROOM_MAP[p.home || 'hall'] ? ROOM_MAP[p.home || 'hall'].name : '—';
      const opts = ROOMS.map(function (r) {
        return '<option value="' + r.id + '"' + ((p.home || 'hall') === r.id ? ' selected' : '') + '>' + r.name + '</option>';
      }).join('');
      return '' +
        '<div class="staff">' +
        '<span class="staff-fig">' + figureCached(p).svg + '<i class="dot ' + esc(p.status) + '"></i></span>' +
        '<div class="staff-main">' +
        '<div class="staff-name"><input class="staff-name-input" data-name="' + esc(p.id) + '" value="' + esc(p.name) + '" maxlength="12" aria-label="이름"></div>' +
        '<div class="staff-meta">' + esc(p.role || '') + ' · ' + home + ' · <code class="tok">' + esc(tok) + '</code></div>' +
        '</div>' +
        '<div class="staff-tools">' +
        '<button class="btn btn-mini" data-action="status" data-pickle="' + esc(p.id) + '">' + (p.status === 'working' ? '대기로' : '집무로') + '</button>' +
        '<select class="room-select" data-move="' + esc(p.id) + '" aria-label="자리 옮기기">' + opts + '</select>' +
        '<button class="btn btn-mini btn-ghost" data-action="aitoken" data-pickle="' + esc(p.id) + '">AI 주소</button>' +
        '</div>' +
        '</div>';
    }).join('');
  }

  /* --- 홍문관 --- */
  function renderLibrary() {
    const sel = $('#taskOwner');
    if (sel && !sel.options.length) {
      sel.innerHTML = pickles().map(function (p) {
        return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>';
      }).join('');
    }
    const ul = $('#boardList');
    if (ul) {
      const items = boardList();
      ul.innerHTML = items.length ? items.map(function (b) {
        const owner = pickleInfo(b.owner);
        const ownerOpts = pickles().map(function (p) {
          return '<option value="' + esc(p.id) + '"' + (p.id === b.owner ? ' selected' : '') + '>' + esc(p.name) + '</option>';
        }).join('');
        return '<li class="slip' + (b.status === 'done' ? ' done' : '') + '">' +
          '<button class="slip-state ' + esc(b.status) + '" data-action="cycle" data-item="' + esc(b.id) + '">' + BOARD_LABEL[b.status] + '</button>' +
          '<span class="slip-title">' + esc(b.title) + '</span>' +
          '<select class="slip-owner" data-owner="' + esc(b.id) + '" aria-label="담당 신하">' + ownerOpts + '</select>' +
          '<span class="slip-meta">' + esc(owner.name) + ' · ' + dateOf(b.ts) + '</span>' +
          '<button class="icon-btn" data-action="del-board" data-item="' + esc(b.id) + '" aria-label="지우기">✕</button>' +
          '</li>';
      }).join('') : '<li class="empty small">보드가 비어 있습니다.</li>';
    }
    const ml = $('#memoList');
    if (ml) {
      const items = memoList();
      ml.innerHTML = items.length ? items.map(function (m) {
        return '<li class="memo"><span>' + esc(m.text) + '</span>' +
          '<span class="memo-meta">' + dateOf(m.ts) + ' ' + timeOf(m.ts) + '</span>' +
          '<button class="icon-btn" data-action="del-memo" data-item="' + esc(m.id) + '" aria-label="지우기">✕</button></li>';
      }).join('') : '<li class="empty small">메모가 없습니다.</li>';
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
  }

  function openRoom(id) {
    if (!ROOM_MAP[id]) return;
    active = id;
    try { localStorage.setItem('josen.room.v1', id); } catch (e) { /* 무시 */ }
    renderTabs();
    renderPanelHead();
    $('#panelBody').innerHTML = template(id);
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
          toast('⚙️ 설정 → AI 비서에 제미나이 또는 클로드 키를 넣으면 정승이 답합니다');
        }
        return;
      }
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
      }
    });

    body.addEventListener('scroll', function (e) {
      if (e.target && e.target.id === 'chatList') {
        const el = e.target;
        chatPinned = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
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
    if (c.auth) base.searchParams.set('auth', c.auth);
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

  function openSettings() {
    const c = Store.cfg();
    $('#dbUrl').value = c.url || DEFAULT_DB_URL;
    $('#dbUrl').placeholder = DEFAULT_DB_URL;
    $('#dbAuth').value = c.auth || '';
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
    document.body.classList.remove('modal-open');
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
      setStatus('dbStatus', '연결하는 중…', 'info');
      try {
        await Store.connect({ url: url, auth: $('#dbAuth').value.trim() });
        setStatus('dbStatus', '연결되었습니다. 이제 회의실·보드·비서 상태가 실시간으로 오갑니다.', 'ok');
        toast('실시간 DB에 연결되었습니다');
        renderTokens();
      } catch (err) {
        Store.useLocal();
        setStatus('dbStatus', '연결 실패: ' + (err.message || err) + ' — 규칙(Read/Write 허용)을 확인하십시오.', 'err');
      }
    });

    $('#dbTest').addEventListener('click', async function () {
      const url = $('#dbUrl').value.trim().replace(/\/+$/, '');
      if (!url) { setStatus('dbStatus', 'DB 주소를 넣어 주십시오', 'err'); return; }
      const full = (/^https?:\/\//i.test(url) ? url : 'https://' + url) + '/.json' + ($('#dbAuth').value.trim() ? '?auth=' + encodeURIComponent($('#dbAuth').value.trim()) : '');
      setStatus('dbStatus', '확인하는 중…', 'info');
      try {
        const r = await fetch(full);
        if (r.ok) setStatus('dbStatus', 'DB 응답 정상 (HTTP ' + r.status + ')', 'ok');
        else setStatus('dbStatus', 'DB 응답 HTTP ' + r.status + ' — 주소와 규칙을 확인하십시오', 'err');
      } catch (err) {
        setStatus('dbStatus', '연결할 수 없습니다: ' + (err.message || err), 'err');
      }
    });

    $('#dbLocal').addEventListener('click', function () {
      Store.localOnly();
      setStatus('dbStatus', '한지 모드(이 브라우저 저장)로 돌아왔습니다.', 'info');
      toast('한지 모드로 전환했습니다');
    });

    AI_ORDER.forEach(function (seat) {
      const s = AI_SEATS[seat];
      $('#seatSave_' + seat).addEventListener('click', function () {
        saveAISeat(seat, $('#seatKey_' + seat).value, $('#seatModel_' + seat).value);
        fillSeatBox(seat, readAI()[seat]);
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

  return { boot: boot, toast: toast };
})();

if (!window.__NO_BOOT__) App.boot();
