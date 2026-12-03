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

const PICKLE_DEFAULTS = [
  { id: 'sosin',  name: '소신',     mark: 'ㄱ', color: '#a3261d', role: '영의정 · 전담 비서', home: 'secretariat', status: 'working' },
  { id: 'jaei',   name: '재이 비서', mark: 'ㅈ', color: '#26456b', role: '게스트 · 협업',   home: 'secretariat', status: 'idle' },
  { id: 'guest1', name: '시운 비서', mark: 'ㅅ', color: '#1f6f66', role: '게스트 · 협업',   home: 'hall',        status: 'idle' },
  { id: 'guest2', name: '게스트 2',  mark: '2',  color: '#7a5a12', role: '게스트 슬롯',    home: 'hall',        status: 'idle' }
];

const STATUS_LABEL = { working: '집무 중', idle: '대기', away: '외출' };
const BOARD_LABEL = { open: '어명', doing: '진행', done: '완료' };

const LS_PREFIX = 'josen.office.v1.';
const COLLS = ['chat', 'board', 'memos', 'pickles', 'tokens'];
const CFG_KEY = 'josen.db.v1';
const DEFAULT_DB_URL = 'https://joseon-pickle-office-default-rtdb.firebaseio.com';
const AI_KEY = 'josen.ai.v1';
const AI_TOGGLE_KEY = 'josen.ai.v1.toggle';
const MAX_CHAT = 120;

const AI_DEFAULTS = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4o-mini',
  openrouter: 'openai/gpt-4o-mini',
  anthropic: 'claude-sonnet-4-5'
};
const AI_LABEL = {
  gemini: 'Google Gemini',
  openai: 'OpenAI (GPT)',
  openrouter: 'OpenRouter',
  anthropic: 'Anthropic (Claude)'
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
    /* 이미 저장된 소신의 호칭을 ‘영의정 · 전담 비서’로 올린다 (처음 한 번만 바뀐다) */
    const sn = state.pickles.sosin;
    if (sn && sn.role !== '영의정 · 전담 비서') {
      const fixed = Object.assign({}, sn, { role: '영의정 · 전담 비서' });
      state.pickles.sosin = fixed;
      writeLocal('pickles');
      fbPut('pickles/sosin', fixed);
    }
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

function readAI() {
  try {
    const raw = localStorage.getItem(AI_KEY);
    if (!raw) return { provider: 'gemini', key: '', model: '' };
    const o = JSON.parse(raw) || {};
    return { provider: o.provider || 'gemini', key: o.key || '', model: o.model || '' };
  } catch (e) {
    return { provider: 'gemini', key: '', model: '' };
  }
}
function writeAI(o) {
  localStorage.setItem(AI_KEY, JSON.stringify({
    provider: o.provider || 'gemini',
    key: o.key || '',
    model: o.model || ''
  }));
}
/* AI 비서 토글: 사용자가 직접 끈 적이 없으면 AI 열쇠가 있을 때 켜 둔다 */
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
  return p == null ? !!readAI().key : p;
}
function errText(d) {
  if (!d) return '';
  if (d.error) return d.error.message || JSON.stringify(d.error);
  return '';
}

async function callAI(history) {
  const ai = readAI();
  if (!ai.key) throw new Error('AI 열쇠가 설정되지 않았습니다. ⚙️ 설정에서 입력하시오.');
  const model = ai.model || AI_DEFAULTS[ai.provider] || AI_DEFAULTS.gemini;
  const sys = '당신은 조선 궁궐 비서실의 우의정 "제미나이"입니다. 전하를 모시며 영의정 "소신"과 함께 일하고, 1초 즉시 대답과 초안 정리를 맡습니다. 사용자를 "전하"라 부르고, 간결하고 정중한 사극 말투로 세 문장 이내로 답합니다. 사실과 실무 정보는 정확히 전합니다.';

  if (ai.provider === 'gemini') {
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

  if (ai.provider === 'anthropic') {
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

  const isRouter = ai.provider === 'openrouter';
  const url = isRouter ? 'https://openrouter.ai/api/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ai.key };
  if (isRouter) {
    headers['HTTP-Referer'] = location.origin;
    headers['X-Title'] = 'Joseon Pickle Office';
  }
  const r = await fetch(url, {
    method: 'POST',
    headers: headers,
    body: JSON.stringify({
      model: model,
      messages: [{ role: 'system', content: sys }].concat(history),
      max_tokens: 600
    })
  });
  const d = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error(errText(d) || ('HTTP ' + r.status));
  const ch = d.choices && d.choices[0];
  const out = (ch && ch.message && ch.message.content) ? ch.message.content : '(빈 응답)';
  return String(out).trim();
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

/* --- 2등신(SD) 캐릭터 · 현수 전하 --- */
function kingSvg() {
  var id = artId('kg');
  return svgOpen(100, 132) +
    '<defs>' +
      '<linearGradient id="' + id + 'robe" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#d94b36"/><stop offset=".45" stop-color="#b02d22"/><stop offset="1" stop-color="#7d1a13"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'skin" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffe9d3"/><stop offset="1" stop-color="#f7d2ad"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'hat" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#5a5a68"/><stop offset="1" stop-color="#161620"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + id + 'gold" cx=".35" cy=".3" r=".8">' +
        '<stop offset="0" stop-color="#ffeaa8"/><stop offset="1" stop-color="#c28f16"/>' +
      '</radialGradient>' +
    '</defs>' +
    '<g class="body-grp">' +
      '<ellipse class="foot foot-l" cx="40" cy="123" rx="9" ry="4.6" fill="#2b1a0c"/>' +
      '<ellipse class="foot foot-r" cx="61" cy="123" rx="9" ry="4.6" fill="#2b1a0c"/>' +
      '<path d="M50 54 C 66 54 76 65 79 82 L 85 109 Q 87 117 79 117 L 21 117 Q 13 117 15 109 L 21 82 C 24 65 34 54 50 54 Z" fill="url(#' + id + 'robe)" stroke="rgba(105,25,15,.45)" stroke-width="1.4"/>' +
      '<path d="M79 82 L 85 109 Q 87 117 79 117 L 68 117 C 74 104 78 92 79 82 Z" fill="rgba(0,0,0,.13)"/>' +
      '<path d="M15 107 H85 L86 113.5 H14 Z" fill="#c9a227" opacity=".92"/>' +
      '<path d="M15 107 H85" stroke="#f4dc90" stroke-width="1" opacity=".75"/>' +
      '<path d="M50 63 V 111" stroke="#8d1f17" stroke-width="2" opacity=".8"/>' +
      '<path d="M40 55 Q50 66 60 55 L 64 60 Q50 74 36 60 Z" fill="#fdf6e6"/>' +
      '<path d="M40 55 Q50 66 60 55" fill="none" stroke="#e3cfa8" stroke-width="1.1"/>' +
      '<circle cx="50" cy="90" r="10.5" fill="url(#' + id + 'gold)"/>' +
      '<circle cx="50" cy="90" r="10.5" fill="none" stroke="#8d1f17" stroke-width="1" opacity=".4"/>' +
      '<path d="M44 92 q3 -6 6 -2 q3 4 6 -1" fill="none" stroke="#8d1f17" stroke-width="1.4" stroke-linecap="round"/>' +
      '<circle cx="47" cy="86.4" r="1.2" fill="#8d1f17"/>' +
      '<g class="arm-rest">' +
        '<path d="M25 70 q-9 7 -7 18 q1 5 7 3 q6 -3 5 -13 z" fill="#a8281e"/>' +
        '<path d="M75 70 q9 7 7 18 q-1 5 -7 3 q-6 -3 -5 -13 z" fill="#a8281e"/>' +
        '<circle cx="21.5" cy="93.5" r="5.6" fill="url(#' + id + 'skin)"/>' +
        '<circle cx="78.5" cy="93.5" r="5.6" fill="url(#' + id + 'skin)"/>' +
      '</g>' +
      '<g class="arm-point">' +
        '<path d="M74 76 Q 85 72 90 64" fill="none" stroke="#a8281e" stroke-width="11.5" stroke-linecap="round"/>' +
        '<circle cx="95" cy="60" r="11" fill="url(#' + id + 'gold)" opacity=".28"/>' +
        '<circle cx="92" cy="62" r="6" fill="url(#' + id + 'skin)"/>' +
        '<path d="M95 60 L 101 55" stroke="#f9d9b9" stroke-width="4.4" stroke-linecap="round"/>' +
        '<path d="M89 57 q4 -2 6 1" fill="none" stroke="#e8b994" stroke-width="1.2" stroke-linecap="round"/>' +
        '<g class="point-fx">' +
          '<circle cx="100" cy="52" r="9" fill="none" stroke="#f2c94c" stroke-width="2.4" opacity=".95"/>' +
          '<path d="M94 45 l 1 -6 M100 62 l 6 1 M89 47 l -5 -3" stroke="#f2c94c" stroke-width="2.2" stroke-linecap="round"/>' +
        '</g>' +
      '</g>' +
      '<circle cx="50" cy="41" r="30" fill="url(#' + id + 'skin)"/>' +
      '<ellipse cx="20.4" cy="43" rx="4.4" ry="5.4" fill="#f9d9b9"/>' +
      '<ellipse cx="79.6" cy="43" rx="4.4" ry="5.4" fill="#f9d9b9"/>' +
      '<path d="M22 31 Q26 16 50 15 Q74 16 78 31 Q66 22 50 24 Q34 22 22 31 Z" fill="#3a2517"/>' +
      '<g>' +
        '<path d="M30 22 Q30 4 50 3 Q70 4 70 22 Z" fill="url(#' + id + 'hat)"/>' +
        '<rect x="27" y="19" width="46" height="6" rx="3" fill="#12121a"/>' +
        '<path d="M27 22 H 14" stroke="#12121a" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M73 22 H 86" stroke="#12121a" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M32 12 Q50 4 68 12" fill="none" stroke="#c9a227" stroke-width="1.3" opacity=".85"/>' +
        '<circle cx="50" cy="9" r="2.2" fill="#c9a227"/>' +
        '<path d="M32 6 Q50 -1 68 6" fill="none" stroke="#c9a227" stroke-width="1" opacity=".45"/>' +
      '</g>' +
      '<g class="eyes">' +
        '<ellipse cx="38.5" cy="43" rx="9.4" ry="10.8" fill="#fffdf8"/>' +
        '<ellipse cx="61.5" cy="43" rx="9.4" ry="10.8" fill="#fffdf8"/>' +
        '<circle cx="39.4" cy="44.4" r="6.4" fill="#2b2b3e"/>' +
        '<circle cx="62.4" cy="44.4" r="6.4" fill="#2b2b3e"/>' +
        '<circle cx="36.8" cy="41" r="2.7" fill="#fff"/>' +
        '<circle cx="59.8" cy="41" r="2.7" fill="#fff"/>' +
        '<circle cx="41.8" cy="47.6" r="1.35" fill="#d8ecff"/>' +
        '<circle cx="64.8" cy="47.6" r="1.35" fill="#d8ecff"/>' +
      '</g>' +
      '<ellipse cx="24.6" cy="55.5" rx="6.6" ry="4" fill="#f28b78" opacity=".55"/>' +
      '<ellipse cx="75.4" cy="55.5" rx="6.6" ry="4" fill="#f28b78" opacity=".55"/>' +
      '<path d="M48.8 49.4 q1.6 1.4 -1.2 1.8" fill="none" stroke="#e2ab88" stroke-width="1.2" stroke-linecap="round"/>' +
      '<path d="M45.6 57 q2.2 2.7 4.4 0 q2.2 2.7 4.4 0" fill="none" stroke="#a8543c" stroke-width="1.7" stroke-linecap="round"/>' +
    '</g>' +
    '<g class="work-tool">' + sparkArt(78, 26, 4.6) + sparkArt(23, 21, 3.4) + sparkArt(87, 47, 2.8) + '</g>' +
    '</svg>';
}

/* --- 현수 전하 · 어좌에 앉은 모습 --- */
function kingSeatedSvg() {
  var id = artId('ks');
  return svgOpen(100, 132) +
    '<defs>' +
      '<linearGradient id="' + id + 'robe" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#d94b36"/><stop offset=".45" stop-color="#b02d22"/><stop offset="1" stop-color="#7d1a13"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'skin" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffe9d3"/><stop offset="1" stop-color="#f7d2ad"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'hat" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#5a5a68"/><stop offset="1" stop-color="#161620"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + id + 'gold" cx=".35" cy=".3" r=".8">' +
        '<stop offset="0" stop-color="#ffeaa8"/><stop offset="1" stop-color="#c28f16"/>' +
      '</radialGradient>' +
    '</defs>' +
    '<g class="body-grp">' +
      /* 의자에 앉은 몸통 둥근 그림자 */
      '<ellipse cx="50" cy="110" rx="26" ry="5" fill="rgba(60,20,6,.28)"/>' +
      /* 늘어뜨린 다리 */
      '<rect x="37" y="100" width="11" height="20" rx="5" fill="#4a2013"/>' +
      '<rect x="52" y="100" width="11" height="20" rx="5" fill="#4a2013"/>' +
      '<ellipse cx="40" cy="123" rx="8.4" ry="4.4" fill="#2b1a0c"/>' +
      '<ellipse cx="60" cy="123" rx="8.4" ry="4.4" fill="#2b1a0c"/>' +
      /* 곤룡포 */
      '<path d="M50 54 C 63 54 71 63 72 78 L 74 96 L 26 96 C 27 63 35 54 50 54 Z" fill="url(#' + id + 'robe)" stroke="rgba(105,25,15,.45)" stroke-width="1.4"/>' +
      /* 무릎 (옷자락) */
      '<path d="M27 88 Q 50 84 73 88 L 75 104 Q 50 112 25 104 Z" fill="url(#' + id + 'robe)" stroke="rgba(105,25,15,.45)" stroke-width="1.2"/>' +
      '<path d="M25.6 102 Q 50 110 74.4 102 L 75 106.5 Q 50 114.5 25 106.5 Z" fill="#c9a227" opacity=".92"/>' +
      '<path d="M50 62 V 96" stroke="#8d1f17" stroke-width="2" opacity=".75"/>' +
      /* 동정 */
      '<path d="M40 55 Q50 66 60 55 L 64 60 Q50 74 36 60 Z" fill="#fdf6e6"/>' +
      '<path d="M40 55 Q50 66 60 55" fill="none" stroke="#e3cfa8" stroke-width="1.1"/>' +
      /* 가슴 용보 */
      '<circle cx="50" cy="80" r="9.6" fill="url(#' + id + 'gold)"/>' +
      '<circle cx="50" cy="80" r="9.6" fill="none" stroke="#8d1f17" stroke-width="1" opacity=".4"/>' +
      '<path d="M44.6 82 q2.8 -5.6 5.6 -1.8 q2.8 3.8 5.6 -1" fill="none" stroke="#8d1f17" stroke-width="1.3" stroke-linecap="round"/>' +
      /* 팔 (쉬는 자세) */
      '<g class="arm-rest">' +
        '<path d="M26 68 q-8 8 -6 18" fill="none" stroke="#a8281e" stroke-width="11" stroke-linecap="round"/>' +
        '<path d="M74 68 q8 8 6 18" fill="none" stroke="#a8281e" stroke-width="11" stroke-linecap="round"/>' +
        '<ellipse cx="27" cy="93" rx="5.6" ry="4.6" fill="url(#' + id + 'skin)"/>' +
        '<ellipse cx="73" cy="93" rx="5.6" ry="4.6" fill="url(#' + id + 'skin)"/>' +
      '</g>' +
      /* 팔 (지시 자세) */
      '<g class="arm-point">' +
        '<path d="M73 74 Q 84 70 90 62" fill="none" stroke="#a8281e" stroke-width="11.5" stroke-linecap="round"/>' +
        '<circle cx="95" cy="58" r="11" fill="url(#' + id + 'gold)" opacity=".28"/>' +
        '<circle cx="92" cy="60" r="6" fill="url(#' + id + 'skin)"/>' +
        '<path d="M95 58 L 101 53" stroke="#f9d9b9" stroke-width="4.4" stroke-linecap="round"/>' +
        '<path d="M89 55 q4 -2 6 1" fill="none" stroke="#e8b994" stroke-width="1.2" stroke-linecap="round"/>' +
        '<g class="point-fx">' +
          '<circle cx="100" cy="50" r="9" fill="none" stroke="#f2c94c" stroke-width="2.4" opacity=".95"/>' +
          '<path d="M94 43 l 1 -6 M100 60 l 6 1 M89 45 l -5 -3" stroke="#f2c94c" stroke-width="2.2" stroke-linecap="round"/>' +
        '</g>' +
      '</g>' +
      /* 머리 */
      '<circle cx="50" cy="38" r="30" fill="url(#' + id + 'skin)"/>' +
      '<ellipse cx="20.4" cy="40" rx="4.4" ry="5.4" fill="#f9d9b9"/>' +
      '<ellipse cx="79.6" cy="40" rx="4.4" ry="5.4" fill="#f9d9b9"/>' +
      '<path d="M22 28 Q26 13 50 12 Q74 13 78 28 Q66 19 50 21 Q34 19 22 28 Z" fill="#3a2517"/>' +
      '<g>' +
        '<path d="M30 19 Q30 1 50 0 Q70 1 70 19 Z" fill="url(#' + id + 'hat)"/>' +
        '<rect x="27" y="16" width="46" height="6" rx="3" fill="#12121a"/>' +
        '<path d="M27 19 H 14" stroke="#12121a" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M73 19 H 86" stroke="#12121a" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M32 9 Q50 1 68 9" fill="none" stroke="#c9a227" stroke-width="1.3" opacity=".85"/>' +
        '<circle cx="50" cy="6" r="2.2" fill="#c9a227"/>' +
      '</g>' +
      '<g class="eyes">' +
        '<ellipse cx="38.5" cy="40" rx="9.4" ry="10.8" fill="#fffdf8"/>' +
        '<ellipse cx="61.5" cy="40" rx="9.4" ry="10.8" fill="#fffdf8"/>' +
        '<circle cx="39.4" cy="41.4" r="6.4" fill="#2b2b3e"/>' +
        '<circle cx="62.4" cy="41.4" r="6.4" fill="#2b2b3e"/>' +
        '<circle cx="36.8" cy="38" r="2.7" fill="#fff"/>' +
        '<circle cx="59.8" cy="38" r="2.7" fill="#fff"/>' +
        '<circle cx="41.8" cy="44.6" r="1.35" fill="#d8ecff"/>' +
        '<circle cx="64.8" cy="44.6" r="1.35" fill="#d8ecff"/>' +
      '</g>' +
      '<ellipse cx="24.6" cy="52" rx="6.6" ry="4" fill="#f28b78" opacity=".55"/>' +
      '<ellipse cx="75.4" cy="52" rx="6.6" ry="4" fill="#f28b78" opacity=".55"/>' +
      '<path d="M48.8 46.4 q1.6 1.4 -1.2 1.8" fill="none" stroke="#e2ab88" stroke-width="1.2" stroke-linecap="round"/>' +
      '<path d="M45.6 54 q2.2 2.7 4.4 0 q2.2 2.7 4.4 0" fill="none" stroke="#a8543c" stroke-width="1.7" stroke-linecap="round"/>' +
    '</g>' +
    '<g class="work-tool">' + sparkArt(78, 22, 4.4) + sparkArt(22, 18, 3.2) + '</g>' +
    '</svg>';
}

/* --- 2등신(SD) 조선 신하 캐릭터 · 공통 부품 --- */
var SD_LOOK = {
  sosin:  { robe: ['#63c0d0', '#2d829a', '#17566b'], hat: 'samo',    prop: 'brush',  patch: true  },
  jaei:   { robe: ['#7fd0b2', '#379c85', '#1d6b59'], hat: 'yugeon',  prop: 'fan',    patch: false },
  guest1: { robe: ['#d0788e', '#9c3d5b', '#6d2440'], hat: 'samo2',   prop: 'scroll', patch: false },
  guest2: { robe: ['#6f8cc4', '#3b5588', '#243a60'], hat: 'yugeon2', prop: '',       patch: false }
};

/* 손에 드는 물건 */
function sdPropArt(kind) {
  if (kind === 'brush') {
    return '<g transform="translate(75,93.6) rotate(20)">' +
      '<rect x="-1.6" y="-25" width="3.2" height="18.6" rx="1.6" fill="#8a5a2c"/>' +
      '<rect x="-1.8" y="-8.4" width="3.6" height="3.2" rx=".6" fill="#c9a227"/>' +
      '<path d="M-2.6 -25 h5.2 l1.4 -8 h-8 z" fill="#33333c"/>' +
    '</g>';
  }
  if (kind === 'fan') {
    return '<g transform="translate(24,96) rotate(-16)">' +
      '<path d="M0 0 L -15 -12 A 19.5 19.5 0 0 1 13.5 -8 Z" fill="#f7ead0" stroke="#8a6a48" stroke-width="1.1"/>' +
      '<path d="M0 0 L -9 -8 M0 0 L -3 -12 M0 0 L 4 -10.5 M0 0 L 10.5 -8.5" stroke="#b39a70" stroke-width=".9"/>' +
      '<path d="M0 0 L -1.6 -12.6" stroke="#a3261d" stroke-width="1.3"/>' +
      '<circle cx="0" cy="0" r="1.9" fill="#c9a227"/>' +
    '</g>';
  }
  if (kind === 'scroll') {
    return '<g transform="translate(77,95) rotate(-10)">' +
      '<rect x="-5.8" y="-21" width="11.6" height="21" rx="2.4" fill="#fbf3df" stroke="#8a6a48" stroke-width=".9"/>' +
      '<rect x="-7" y="-24.4" width="14" height="5" rx="2.5" fill="#e7d3ac" stroke="#8a6a48" stroke-width=".9"/>' +
      '<rect x="-7" y="-0.6" width="14" height="5" rx="2.5" fill="#e7d3ac" stroke="#8a6a48" stroke-width=".9"/>' +
      '<path d="M-5.4 -13.4 H 5.4" stroke="#c9a227" stroke-width="1.4"/>' +
      '<path d="M-3 -8.4 H 3" stroke="#c9a227" stroke-width=".9" opacity=".7"/>' +
    '</g>';
  }
  return '';
}

/* 관모: 사모(관리) · 유건(선비) */
function sdHatArt(id, kind) {
  if (kind === 'samo' || kind === 'samo2') {
    var gold = kind === 'samo';
    return '<g class="hat">' +
      '<rect x="26.8" y="6.2" width="7.4" height="17.4" rx="3.2" transform="rotate(-11 30.5 14.9)" fill="#2f2f3c"/>' +
      '<rect x="65.8" y="6.2" width="7.4" height="17.4" rx="3.2" transform="rotate(11 69.5 14.9)" fill="#2f2f3c"/>' +
      '<path d="M31 26 Q 31 5 50 5 Q 69 5 69 26 Z" fill="url(#' + id + 'hat)"/>' +
      '<rect x="29" y="21" width="42" height="6" rx="3" fill="#12121a"/>' +
      (gold
        ? '<path d="M35 13.5 Q 50 4.4 65 13.5" fill="none" stroke="#c9a227" stroke-width="1.1" opacity=".85"/>' +
          '<circle cx="50" cy="8.6" r="1.7" fill="#c9a227"/>'
        : '<path d="M36 14.5 Q 50 6.6 64 14.5" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="1.1"/>') +
    '</g>';
  }
  if (kind === 'yugeon' || kind === 'yugeon2') {
    return '<g class="hat">' +
      (kind === 'yugeon2' ? '<ellipse cx="50" cy="9.6" rx="6.4" ry="3.4" fill="#2b3347"/>' : '') +
      '<path d="M23 28 Q 23 9 50 9 Q 77 9 77 28 Z" fill="url(#' + id + 'hat)"/>' +
      '<rect x="21.5" y="23.4" width="57" height="6" rx="3" fill="#12121a"/>' +
      '<path d="M27 16 Q 50 7.4 73 16" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="1.4"/>' +
      '<path d="M35 24.6 Q 50 20.6 65 24.6" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="1.1"/>' +
    '</g>';
  }
  return '';
}

/* 머리 · 얼굴 (둥근 살구빛 얼굴, 큰 눈, 발그레한 볼) */
function sdFaceArt(id, o) {
  var mouth = o.mouth === 'o'
    ? '<ellipse cx="50" cy="58" rx="2.6" ry="3" fill="#a8543c"/>'
    : '<path d="M46.6 56.6 q3.4 3.4 6.8 0" fill="none" stroke="#a8543c" stroke-width="1.8" stroke-linecap="round"/>';
  return '<g class="eyes">' +
      '<ellipse cx="37.6" cy="45" rx="9.6" ry="11" fill="#fffdf8"/>' +
      '<ellipse cx="62.4" cy="45" rx="9.6" ry="11" fill="#fffdf8"/>' +
      '<ellipse cx="38.4" cy="46.4" rx="6.5" ry="7.3" fill="#2b2436"/>' +
      '<ellipse cx="63.2" cy="46.4" rx="6.5" ry="7.3" fill="#2b2436"/>' +
      '<circle cx="35.9" cy="42.6" r="2.8" fill="#fff"/>' +
      '<circle cx="60.7" cy="42.6" r="2.8" fill="#fff"/>' +
      '<circle cx="41.2" cy="49.6" r="1.4" fill="#d8ecff"/>' +
      '<circle cx="66" cy="49.6" r="1.4" fill="#d8ecff"/>' +
    '</g>' +
    '<ellipse cx="24.4" cy="54.5" rx="6.4" ry="3.8" fill="#f28b78" opacity=".5"/>' +
    '<ellipse cx="75.6" cy="54.5" rx="6.4" ry="3.8" fill="#f28b78" opacity=".5"/>' +
    '<path d="M49.4 51.6 q1.6 1.3 -1.1 1.7" fill="none" stroke="#e2ab88" stroke-width="1.2" stroke-linecap="round"/>' +
    mouth;
}

/* 신하 한 사람 전체 (2등신 SD) */
function sdFigure(p) {
  var id = artId('sd');
  var look = SD_LOOK[(p && p.id) || 'guest2'] || SD_LOOK.guest2;
  var rb = look.robe;
  var dark = shade(rb[2], -0.35);
  var robePath = 'M50 63 C 39 63 32 70 30 81 L 21 103 Q 18 109 26 109 L 74 109 Q 82 109 79 103 L 70 81 C 68 70 61 63 50 63 Z';
  var sleeve = shade(rb[1], -0.17);
  var collar = look.patch
    ? '<path d="M37 66.5 Q 50 79 63 66.5 L 67 70 Q 50 86 33 70 Z" fill="#fbf4e2" stroke="#e3cfa8" stroke-width="1"/>' +
      '<path d="M37.4 67.2 Q 50 79.4 62.6 67.2" fill="none" stroke="' + rb[2] + '" stroke-width="1.6" opacity=".3"/>'
    : '<path d="M38.5 66 L 50 93 L 61.5 66 L 65 67.6 L 50 98 L 35 67.6 Z" fill="#fbf4e2" stroke="#e3cfa8" stroke-width=".9"/>' +
      '<path d="M38.5 66.4 L 50 93" fill="none" stroke="' + dark + '" stroke-width="1" opacity=".28"/>' +
      '<path d="M61.5 66.4 L 50 93" fill="none" stroke="' + dark + '" stroke-width="1" opacity=".28"/>';
  var belt = look.patch
    ? '<path d="M25.6 89.6 Q 50 93.6 74.4 89.6 L 75 97 Q 50 101 25.2 97 Z" fill="#15263a"/>' +
      '<path d="M25.8 90.4 Q 50 94.4 74.2 90.4" fill="none" stroke="#c9a227" stroke-width=".9" opacity=".7"/>' +
      '<path d="M25.4 96.4 Q 50 100.4 74.6 96.4" fill="none" stroke="#c9a227" stroke-width=".9" opacity=".7"/>' +
      '<rect x="43.6" y="89.2" width="12.8" height="9.4" rx="2.2" fill="url(#' + id + 'gold)"/>' +
      '<rect x="47" y="92.1" width="6" height="3.6" rx="1" fill="#7d5a12"/>'
    : '<path d="M25.6 92 Q 50 96 74.4 92 L 75 98.4 Q 50 102.4 25.2 98.4 Z" fill="#6d211c"/>' +
      '<path d="M25.8 92.6 Q 50 96.6 74.2 92.6" fill="none" stroke="#c9a227" stroke-width=".9" opacity=".6"/>';
  var goreumCol = look.patch ? '#c0392b' : '#fbf4e2';
  var goreum = '<path d="M41.4 86.6 q-3.2 6 -4.4 12.2" fill="none" stroke="' + goreumCol + '" stroke-width="2.5" stroke-linecap="round"/>' +
    '<path d="M44.6 86.6 q1.4 6.2 -0.8 12.2" fill="none" stroke="' + goreumCol + '" stroke-width="2.5" stroke-linecap="round"/>' +
    '<circle cx="43" cy="86" r="2.5" fill="' + goreumCol + '" stroke="' + (look.patch ? '#8d1f17' : '#dcc7a2') + '" stroke-width=".7"/>';
  var patch = look.patch
    ? '<rect x="51.6" y="68.4" width="18.4" height="15" rx="2" fill="#17293c" stroke="#c9a227" stroke-width="1.5"/>' +
      '<path d="M56.8 73.2 H 65.4 V 79.6" fill="none" stroke="#f2c94c" stroke-width="2.1" stroke-linecap="square"/>'
    : '';
  var hem = '<path d="M21.6 100.4 Q 50 105.4 78.4 100.4 L 79 105.2 Q 50 110.4 21 105.2 Z" fill="' + dark + '"/>' +
    '<path d="M21.9 101 Q 50 106 78.1 101" fill="none" stroke="rgba(255,255,255,.18)" stroke-width=".9"/>';
  return svgOpen(100, 132) +
    '<defs>' +
      '<linearGradient id="' + id + 'robe" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + rb[0] + '"/>' +
        '<stop offset=".5" stop-color="' + rb[1] + '"/>' +
        '<stop offset="1" stop-color="' + rb[2] + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'skin" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffe9d3"/><stop offset="1" stop-color="#f7d2ad"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'hat" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#4b4b58"/><stop offset="1" stop-color="#14141d"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'gold" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffeaa8"/><stop offset="1" stop-color="#c28f16"/>' +
      '</linearGradient>' +
      '<clipPath id="' + id + 'rbclip"><path d="' + robePath + '"/></clipPath>' +
    '</defs>' +
    '<g class="body-grp">' +
      /* 다리 · 버선코(신발) */
      '<g class="foot foot-l">' +
        '<rect x="38.4" y="101" width="7.6" height="19.4" rx="3.8" fill="#4a3a2c"/>' +
        '<ellipse cx="42.2" cy="120.4" rx="8.2" ry="4.3" fill="#2b1a0c"/>' +
      '</g>' +
      '<g class="foot foot-r">' +
        '<rect x="54" y="101" width="7.6" height="19.4" rx="3.8" fill="#4a3a2c"/>' +
        '<ellipse cx="57.8" cy="120.4" rx="8.2" ry="4.3" fill="#2b1a0c"/>' +
      '</g>' +
      /* 도포/단령 몸통 */
      '<path d="' + robePath + '" fill="url(#' + id + 'robe)" stroke="' + dark + '" stroke-width="1.2"/>' +
      '<g clip-path="url(#' + id + 'rbclip)">' +
        '<path d="M70 63 L 100 63 L 100 111 L 72 111 Z" fill="rgba(0,0,0,.12)"/>' +
        '<path d="M32 64 Q 38 72 37 84" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3.2" stroke-linecap="round"/>' +
        hem + belt + patch +
      '</g>' +
      collar + goreum +
      /* 팔 (쉬는 자세) */
      '<g class="arm-rest">' +
        '<path d="M33.5 66.5 Q 24 70 21.4 82 Q 20.4 91.6 27.4 90.6 Q 33.4 89.6 34.2 79 Q 34.6 71.6 37.6 69 Z" fill="' + sleeve + '" stroke="' + dark + '" stroke-width=".8"/>' +
        '<path d="M66.5 66.5 Q 76 70 78.6 82 Q 79.6 91.6 72.6 90.6 Q 66.6 89.6 65.8 79 Q 65.4 71.6 62.4 69 Z" fill="' + sleeve + '" stroke="' + dark + '" stroke-width=".8"/>' +
        '<path d="M21.8 85.4 Q 26.6 89.6 32.4 87.8" fill="none" stroke="' + dark + '" stroke-width="2.6" opacity=".55"/>' +
        '<path d="M78.2 85.4 Q 73.4 89.6 67.6 87.8" fill="none" stroke="' + dark + '" stroke-width="2.6" opacity=".55"/>' +
        '<path d="M25 88.6 h3.2" stroke="#f6c9a4" stroke-width="4.6" stroke-linecap="round"/>' +
        '<path d="M71.8 88.6 h3.2" stroke="#f6c9a4" stroke-width="4.6" stroke-linecap="round"/>' +
        '<ellipse cx="26.4" cy="92.6" rx="5.3" ry="4.8" fill="url(#' + id + 'skin)" stroke="#e6b892" stroke-width=".8"/>' +
        '<ellipse cx="73.6" cy="92.6" rx="5.3" ry="4.8" fill="url(#' + id + 'skin)" stroke="#e6b892" stroke-width=".8"/>' +
        '<path d="M23.4 90.2 q1.4 -1.4 2.6 -.4" fill="none" stroke="#e0ad86" stroke-width="1" stroke-linecap="round"/>' +
        '<path d="M76.6 90.2 q-1.4 -1.4 -2.6 -.4" fill="none" stroke="#e0ad86" stroke-width="1" stroke-linecap="round"/>' +
        sdPropArt(look.prop) +
      '</g>' +
      /* 목 · 머리 */
      '<rect x="44.6" y="59" width="10.8" height="13" rx="4.6" fill="#f6c9a4"/>' +
      '<ellipse cx="50" cy="71" rx="13" ry="4" fill="rgba(0,0,0,.1)"/>' +
      '<circle cx="50" cy="40" r="27.5" fill="url(#' + id + 'skin)" stroke="#eec1a0" stroke-width=".8"/>' +
      '<ellipse cx="22.4" cy="45" rx="4.2" ry="5.4" fill="#f9d9b9"/>' +
      '<ellipse cx="77.6" cy="45" rx="4.2" ry="5.4" fill="#f9d9b9"/>' +
      /* 앞머리 */
      '<path d="M22.8 35 Q 23.6 17.5 50 15.6 Q 76.4 17.5 77.2 35 Q 68.4 24.4 60 27.4 Q 55.6 21.4 50 26.2 Q 44.4 21.4 40 27.4 Q 31.6 24.4 22.8 35 Z" fill="#33200f"/>' +
      '<path d="M27 25.4 Q 50 16.6 73 25.4" fill="none" stroke="rgba(255,255,255,.13)" stroke-width="1.6"/>' +
      '<path d="M23.6 34 Q 20.6 40 21.4 47.6" fill="none" stroke="#33200f" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M76.4 34 Q 79.4 40 78.6 47.6" fill="none" stroke="#33200f" stroke-width="4" stroke-linecap="round"/>' +
      sdHatArt(id, look.hat) +
      '<path d="M24.8 30.2 Q 30.4 25.6 36.6 29.2 Q 42.4 24.8 50 28.2 Q 57.6 24.8 63.4 29.2 Q 69.6 25.6 75.2 30.2 Q 63 34.4 50 33.8 Q 37 34.4 24.8 30.2 Z" fill="#33200f"/>' +
      sdFaceArt(id, { mouth: look.prop === 'scroll' ? 'o' : 'smile' }) +
      /* 팔 (지시 자세) */
      '<g class="arm-point">' +
        '<path d="M70 72 Q 82 68 89 58" fill="none" stroke="' + sleeve + '" stroke-width="11.5" stroke-linecap="round"/>' +
        '<ellipse cx="91.6" cy="55" rx="5.8" ry="5.2" fill="url(#' + id + 'skin)" stroke="#e6b892" stroke-width=".8"/>' +
        '<path d="M94 52.6 L 99 48.8" stroke="#f9d9b9" stroke-width="4.2" stroke-linecap="round"/>' +
        '<g class="point-fx">' +
          '<circle cx="95" cy="44" r="8.4" fill="none" stroke="#f2c94c" stroke-width="2.2"/>' +
          '<path d="M89 38 l 1 -5.4 M100 50 l 5 .8 M85 40 l -4.6 -2.4" stroke="#f2c94c" stroke-width="2" stroke-linecap="round"/>' +
        '</g>' +
      '</g>' +
    '</g>' +
    '<g class="work-tool">' + sparkArt(80, 24, 4) + sparkArt(20, 30, 3.2) + '</g>' +
    '</svg>';
}

/* --- 소신 · 전하 전속 비서 (청록 단령 · 금테 흉배 · 사모 · 붓) --- */
function sosinSvg(p) {
  return sdFigure({ id: 'sosin' });
}

/* --- 동료 피클 · 재이 · 시운 · 게스트 (2등신 SD 사람) --- */
function pickleSvg(p) {
  return sdFigure(p || { id: 'guest2' });
}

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
  var AX = 600, AY = 330, BW = 520, BD = 170;
  var CHAR_H = 158;                                  // 캐릭터 키(그림 단위)
  var SEAT = { x: 600, y: 356 };                     // 어좌 착석 기준점(그림 좌표)
  var SEAT_FRAC = 0.833;
  var STAND_SPOT = { x: 0.40, y: 0.40 };             // 어좌 앞(계단 아래) 섬 자리
  var DAIS_LIMIT = 0.38;                             // 단상 앞 경계(plan)
  var PROPS = [                                      // 밟고 지나가지 못할 소품
    { u: 0.125, w: 0.710, r: 0.135 },                // 서안
    { u: 0.670, w: 0.170, r: 0.100 },                // 다과상
    { u: 0.110, w: 0.920, r: 0.090 },                // 화분
    { u: 0.400, w: 0.130, r: 0.070 }                 // 향로
  ];
  var ZONES = {
    throne:      { x: [0.42, 0.62], y: [0.42, 0.62] },
    secretariat: { x: [0.26, 0.56], y: [0.58, 0.90] },
    hall:        { x: [0.54, 0.86], y: [0.54, 0.86] },
    library:     { x: [0.60, 0.88], y: [0.28, 0.54] }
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
        if (r < 0.5) {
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
      var h = baseHeight() * 0.96;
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
  let aiBusy = false;
  let chatPinned = true;

  function boot() {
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
      list.push({
        id: p.id,
        name: p.name,
        status: p.status || 'idle',
        room: ROOM_MAP[p.home] ? p.home : 'hall',
        sig: fig.sig,
        svg: fig.svg,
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
    return readAI().key
      ? '⚑ AI 비서가 켜져 있으면 말씀마다 우의정 제미나이가 답합니다. ‘@’로 시작해도 됩니다.'
      : 'AI 열쇠가 없습니다 — ⚙️ 설정 → AI 비서에 키를 넣으면 우의정 제미나이가 답합니다. ‘@’로 시작해도 됩니다.';
  }

  function template(id) {
    if (id === 'hall') {
      const aiOn = aiToggleDefault();
      return '' +
        '<div class="chat-wrap">' +
        '<div class="chat-list" id="chatList"></div>' +
        '<form class="composer" id="chatForm" autocomplete="off">' +
        '<input id="chatInput" type="text" maxlength="1000" placeholder="대청마루에 말씀을 올리시오…">' +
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
  /* 발신자 표시: 전하 · 영의정 소신 · 우의정 제미나이를 회의록에서 분명히 가른다 */
  function whoOf(m) {
    if (m.who === 'master') return { name: '전하', mark: '殿', color: '#b78a1e' };
    if (m.who === 'gemini') return { name: '우의정 제미나이', mark: '우', color: '#2563eb' };
    /* who 없이 저장된 옛 기록(다른 기기·AI 페이지가 쓴 글)도 표식 ㄱ·이름 소신이면 영의정으로 본다 */
    if (m.who === 'sosin' || (!m.who && (m.mark === 'ㄱ' || m.name === '소신'))) {
      const nm = (state.pickles.sosin && state.pickles.sosin.name) || '소신';
      return { name: /^영의정/.test(nm) ? nm : '영의정 ' + nm, mark: 'ㄱ', color: '#a3261d' };
    }
    const base = state.pickles[m.who] || {};
    if (m.name || m.mark || m.color) {
      return { name: m.name || base.name || m.who, mark: m.mark || base.mark || '?', color: m.color || base.color || '#6b5a45' };
    }
    return { name: base.name || m.who, mark: base.mark || '?', color: base.color || '#6b5a45' };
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
    if (aiBusy) {
      html += '<div class="msg"><span class="avatar" style="--c:#2563eb"><span class="mark">우</span></span>' +
        '<div class="msg-body"><div class="msg-meta">우의정 제미나이 · 생각 중</div>' +
        '<div class="bubble-msg typing"><i></i><i></i><i></i></div></div></div>';
    }
    list.innerHTML = html;
    if (chatPinned) list.scrollTop = list.scrollHeight;
  }

  function collectHistory() {
    const msgs = chatList().slice(-8);
    return msgs.map(function (m) {
      return { role: m.who === 'master' ? 'user' : 'assistant', content: m.text };
    });
  }

  async function sendChat(text, useAI) {
    const clean = String(text || '').trim();
    if (!clean) return;
    Store.addChat({ who: 'master', text: clean });
    if (!useAI) return;
    aiBusy = true;
    renderChat();
    try {
      const reply = await callAI(collectHistory());
      Store.addChat({ who: 'gemini', name: '우의정 제미나이', mark: '우', color: '#2563eb', text: reply, ai: true });
    } catch (err) {
      toast(err && err.message ? err.message : 'AI 응답을 받지 못했습니다');
    } finally {
      aiBusy = false;
      renderChat();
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
    const ai = readAI();
    if (!ai.key) {
      /* 어명 등록은 그대로 두고, 열쇠 설정만 안내한다 */
      toast('어명은 내려졌습니다 — ⚙️ 설정 → AI 비서에 키를 넣으면 신하가 바로 대답합니다');
      return;
    }
    if (orderBusy) {
      toast('앞선 어명에 답하는 중이옵니다. 회신이 오면 다시 내리시오.');
      return;
    }
    orderBusy = true;
    const startedAt = nowMs();
    lastReply = { title: title, text: '', state: 'waiting', ts: startedAt, error: '' };
    renderDesk();
    /* 전하의 지시 연출(‘명을 받들겠사옵니다’) 뒤에 진행 말풍선을 띄운다 */
    const progress = setTimeout(function () {
      if (lastReply && lastReply.state === 'waiting') Stage.sayTo('sosin', '우의정 살피는 중이옵니다…', 120000);
    }, 700);
    /* 답이 연출보다 빨리 와도 말풍선이 덮이지 않게 최소 간격을 둔다 */
    function showReply(text, ms) {
      const wait = Math.max(0, 900 - (nowMs() - startedAt));
      setTimeout(function () { Stage.sayTo('sosin', text, ms, true); }, wait);
    }
    try {
      Store.addChat({ who: 'master', text: '📜 어명 · ' + title });
      const reply = await callAI(collectHistory().slice(-6));
      clearTimeout(progress);
      Store.addChat({ who: 'gemini', name: '우의정 제미나이', mark: '우', color: '#2563eb', text: reply, ai: true });
      lastReply = { title: title, text: reply, state: 'done', ts: nowMs(), error: '' };
      showReply('📜 우의정 제미나이 · ' + shorten(reply, 40), 9000);
      if (active !== 'throne') toast('우의정 제미나이가 어명에 회신을 올렸습니다');
    } catch (err) {
      clearTimeout(progress);
      const msg = (err && err.message) ? err.message : 'AI 응답을 받지 못했습니다';
      lastReply = { title: title, text: '', state: 'error', ts: nowMs(), error: msg };
      showReply('우의정의 답을 얻지 못했사옵니다', 6000);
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
      if (!lastReply) rb.innerHTML = '';
      else if (lastReply.state === 'waiting') {
        rb.innerHTML = '<div class="reply-card"><div class="reply-head">우의정 제미나이 · 회신 준비 중</div>' +
          '<div class="reply-body dim">아뢰오, 살피는 중이옵니다…</div></div>';
      } else if (lastReply.state === 'error') {
        rb.innerHTML = '<div class="reply-card err"><div class="reply-head">우의정 제미나이 · 회신 실패</div>' +
          '<div class="reply-body">' + esc(lastReply.error) + '</div></div>';
      } else {
        rb.innerHTML = '<div class="reply-card"><div class="reply-head">우의정 제미나이의 회신 · ' + timeOf(lastReply.ts) + '</div>' +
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
        const owner = state.pickles[b.owner] || { name: '미정', mark: '·', color: '#6b5a45' };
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
        const owner = state.pickles[b.owner] || { name: '미정', mark: '·', color: '#6b5a45' };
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
        if (!on && !readAI().key) {
          toast('⚙️ 설정 → AI 비서에 키를 넣으면 우의정 제미나이가 답합니다');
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
        const atAI = raw.charAt(0) === '@';
        input.value = '';
        chatPinned = true;
        sendChat(atAI ? raw.slice(1).trim() : raw, aiOn || atAI);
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
  function openSettings() {
    const c = Store.cfg();
    $('#dbUrl').value = c.url || DEFAULT_DB_URL;
    $('#dbUrl').placeholder = DEFAULT_DB_URL;
    $('#dbAuth').value = c.auth || '';
    const ai = readAI();
    $('#aiProvider').value = ai.provider;
    $('#aiKey').value = ai.key;
    $('#aiModel').value = ai.model;
    $('#aiModel').placeholder = AI_DEFAULTS[ai.provider];
    let dbMsg;
    if (mode === 'fb') dbMsg = '실시간 모드로 연결되어 있습니다';
    else if (!c.url) dbMsg = '한지 모드로 지정되어 있습니다 — ‘연결’을 누르면 위 기본 주소로 실시간 연결합니다';
    else dbMsg = '한지 모드로 동작 중입니다 — 실시간 연결을 다시 하려면 ‘연결’을 누르십시오';
    setStatus('dbStatus', dbMsg, mode === 'fb' ? 'ok' : 'info');
    setStatus('aiStatus', ai.key ? (AI_LABEL[ai.provider] + ' 열쇠 저장됨') : '선택 사항입니다', 'info');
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

    $('#aiProvider').addEventListener('change', function () {
      $('#aiModel').placeholder = AI_DEFAULTS[$('#aiProvider').value];
    });

    $('#aiSave').addEventListener('click', function () {
      writeAI({
        provider: $('#aiProvider').value,
        key: $('#aiKey').value.trim(),
        model: $('#aiModel').value.trim()
      });
      setStatus('aiStatus', '저장했습니다. 이 브라우저에만 보관됩니다.', 'ok');
      toast(readAI().key ? 'AI 설정을 저장했습니다 — 이제 신하가 바로 답합니다' : 'AI 설정을 저장했습니다');
      /* 토글을 직접 끈 적이 없으면, 대청마루 버튼도 새 설정을 따라가게 한다 */
      if (aiTogglePref() == null) {
        const tg = $('#aiToggle');
        if (tg) {
          const on = !!readAI().key;
          tg.setAttribute('aria-pressed', on ? 'true' : 'false');
          tg.classList.toggle('on', on);
        }
      }
      const hint = $('#hallHint');
      if (hint) hint.textContent = hallHint();
    });

    $('#aiTest').addEventListener('click', async function () {
      writeAI({
        provider: $('#aiProvider').value,
        key: $('#aiKey').value.trim(),
        model: $('#aiModel').value.trim()
      });
      setStatus('aiStatus', '시험 중…', 'info');
      try {
        const reply = await callAI([{ role: 'user', content: '전하께 한 줄로 문안 인사를 올리시오.' }]);
        setStatus('aiStatus', '응답: ' + reply, 'ok');
      } catch (err) {
        setStatus('aiStatus', '실패: ' + (err.message || err), 'err');
      }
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

App.boot();
