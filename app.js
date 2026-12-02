'use strict';

/* =====================================================================
   조선 궁궐 피클 비서실 · app.js
   한지 모드(localStorage)  ↔  실시간 모드(Firebase Realtime Database REST)
   - 설정은 브라우저 localStorage 에만 저장합니다.
   ===================================================================== */

/* ------------------------------ 기본 정의 ------------------------------ */

const ROOMS = [
  { id: 'throne',      hanja: '御殿',   name: '어전',        sub: '전하 집무실',         note: '어명이 내려지는 곳' },
  { id: 'secretariat', hanja: '秘書室', name: '비서실',      sub: '소신의 자리',         note: '피클들이 출근하는 곳' },
  { id: 'hall',        hanja: '大廳',   name: '대청마루',    sub: '실시간 회의실',       note: '이야기를 나누는 곳' },
  { id: 'library',     hanja: '弘文館', name: '홍문관 서고', short: '홍문관', sub: '어명 작업 보드 · 메모', note: '일과 기록을 쌓는 곳' }
];
const ROOM_MAP = {};
ROOMS.forEach(function (r) { ROOM_MAP[r.id] = r; });

const PICKLE_DEFAULTS = [
  { id: 'sosin',  name: '소신',     mark: 'ㄱ', color: '#a3261d', role: '전하 전담 비서',  home: 'secretariat', status: 'working' },
  { id: 'jaei',   name: '재이 비서', mark: 'ㅈ', color: '#26456b', role: '게스트 · 협업',   home: 'secretariat', status: 'idle' },
  { id: 'guest1', name: '시운 비서', mark: 'ㅅ', color: '#1f6f66', role: '게스트 · 협업',   home: 'hall',        status: 'idle' },
  { id: 'guest2', name: '게스트 2',  mark: '2',  color: '#7a5a12', role: '게스트 슬롯',    home: 'hall',        status: 'idle' }
];

const STATUS_LABEL = { working: '집무 중', idle: '대기', away: '외출' };
const BOARD_LABEL = { open: '어명', doing: '진행', done: '완료' };

const LS_PREFIX = 'josen.office.v1.';
const COLLS = ['chat', 'board', 'memos', 'pickles', 'tokens'];
const CFG_KEY = 'josen.db.v1';
const AI_KEY = 'josen.ai.v1';
const MAX_CHAT = 120;

const AI_DEFAULTS = {
  gemini: 'gemini-2.5-flash',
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
      es.onmessage = function (ev) {
        let d = null;
        try { d = JSON.parse(ev.data); } catch (e) { return; }
        if (!d || d.event === 'keep-alive') return;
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
          state[coll] = d.data || {};
        } else {
          const id = parts[1];
          if (d.data === null) delete state[coll][id];
          else state[coll][id] = d.data;
        }
        emit();
      };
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
    dropLocal: dropLocal,
    addChat: function (msg) {
      const item = { id: uid(), ts: nowMs(), who: msg.who, text: String(msg.text || ''), ai: !!msg.ai };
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
function errText(d) {
  if (!d) return '';
  if (d.error) return d.error.message || JSON.stringify(d.error);
  return '';
}

async function callAI(history) {
  const ai = readAI();
  if (!ai.key) throw new Error('AI 열쇠가 설정되지 않았습니다. ⚙️ 설정에서 입력하시오.');
  const model = ai.model || AI_DEFAULTS[ai.provider] || AI_DEFAULTS.gemini;
  const sys = '당신은 조선 궁궐 비서실의 수석 비서 "소신"입니다. 사용자를 "전하"라 부르고, 간결하고 정중한 사극 말투로 답합니다. 사실과 실무 정보는 정확히 전하고, 답은 세 문장 이내로 짧게 합니다.';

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

/* --- 현수 전하 · 곤룡포와 익선관 --- */
function kingSvg() {
  var id = artId('king');
  return svgOpen(64, 86) +
    '<defs>' +
      '<linearGradient id="' + id + 'r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8402f"/><stop offset=".55" stop-color="#a3261d"/><stop offset="1" stop-color="#7d1a13"/></linearGradient>' +
      '<linearGradient id="' + id + 'h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#45454f"/><stop offset="1" stop-color="#15151c"/></linearGradient>' +
    '</defs>' +
    '<g class="body-grp">' +
      '<ellipse cx="32" cy="82" rx="19" ry="3.2" fill="rgba(60,35,10,.22)"/>' +
      '<path d="M20 38 C 20 34 25 32 32 32 C 39 32 44 34 44 38 L 50 76 C 50 79.5 43 81 32 81 C 21 81 14 79.5 14 76 Z" fill="url(#' + id + 'r)"/>' +
      '<path d="M15 74 C 22 78.5 42 78.5 49 74 L 50 78 C 42 81.5 22 81.5 14 78 Z" fill="#c9a227" opacity=".9"/>' +
      '<path d="M32 33 L 25.5 44 L 32 49 L 38.5 44 Z" fill="#f8ecd0"/>' +
      '<path d="M32 35 L 27.5 43.5 L 32 47 L 36.5 43.5 Z" fill="#e8d5ac"/>' +
      '<circle cx="32" cy="62" r="8" fill="#c9a227" opacity=".92"/>' +
      '<circle cx="32" cy="62" r="5.2" fill="none" stroke="#8d1f17" stroke-width="1"/>' +
      '<path d="M29.6 63.5 q 2.4 -3.4 4.8 0" fill="none" stroke="#8d1f17" stroke-width=".9"/>' +
      '<path d="M17.5 45 C 11.5 51 11.5 62 16.5 66 C 22.5 68.5 25.5 58 25.5 50 Z" fill="#94241b"/>' +
      '<path d="M46.5 45 C 52.5 51 52.5 62 47.5 66 C 41.5 68.5 38.5 58 38.5 50 Z" fill="#94241b"/>' +
      '<circle cx="26.5" cy="64" r="3.6" fill="#f8dcc0"/>' +
      '<circle cx="37.5" cy="64" r="3.6" fill="#f8dcc0"/>' +
      '<circle cx="32" cy="25" r="12.6" fill="#f9dfc4"/>' +
      '<circle cx="19.6" cy="27" r="2.7" fill="#f9dfc4"/>' +
      '<circle cx="44.4" cy="27" r="2.7" fill="#f9dfc4"/>' +
      '<path d="M19.5 22 C 22 13.5 42 13.5 44.5 22 C 39 18.5 25 18.5 19.5 22 Z" fill="#3c2a1b"/>' +
      '<path d="M19 19.5 C 18 7.5 46 7.5 45 19.5 Z" fill="url(#' + id + 'h)"/>' +
      '<path d="M19.4 19.6 H 44.6" stroke="#8f7f5f" stroke-width="1.5"/>' +
      '<path d="M44.6 13.5 C 50 9.5 51.5 15.5 47 18.2 Z" fill="#15151c"/>' +
      '<path d="M19.4 14.4 H 10" stroke="#15151c" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M44.6 14.4 H 54" stroke="#15151c" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M26.4 25.4 q 2.2 -2.4 4.4 0" fill="none" stroke="#3c2a1b" stroke-width="1.7" stroke-linecap="round"/>' +
      '<path d="M33.2 25.4 q 2.2 -2.4 4.4 0" fill="none" stroke="#3c2a1b" stroke-width="1.7" stroke-linecap="round"/>' +
      '<path d="M29.4 31.4 q 2.6 2.4 5.2 0" fill="none" stroke="#a04a35" stroke-width="1.5" stroke-linecap="round"/>' +
      '<ellipse cx="23.4" cy="29.6" rx="2.4" ry="1.7" fill="#e89383" opacity=".5"/>' +
      '<ellipse cx="40.6" cy="29.6" rx="2.4" ry="1.7" fill="#e89383" opacity=".5"/>' +
      '<ellipse cx="24" cy="80" rx="5.4" ry="2.6" fill="#3b1a10"/>' +
      '<ellipse cx="40" cy="80" rx="5.4" ry="2.6" fill="#3b1a10"/>' +
    '</g>' +
    '<g class="work-tool">' + sparkArt(53, 40, 4.6) + sparkArt(45, 30, 3.2) + '</g>' +
    '</svg>';
}

/* --- 소신 · 빨간 ㄱ 피클 --- */
function sosinSvg(p) {
  var id = artId('so');
  var c = (p && p.color) || '#a3261d';
  return svgOpen(64, 86) +
    '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + shade(c, 0.26) + '"/>' +
      '<stop offset=".55" stop-color="' + c + '"/>' +
      '<stop offset="1" stop-color="' + shade(c, -0.3) + '"/>' +
    '</linearGradient></defs>' +
    '<g class="body-grp">' +
      '<ellipse cx="34" cy="82" rx="19" ry="3.2" fill="rgba(60,35,10,.22)"/>' +
      '<path d="M15 31 H 45 Q 55 31 55 41 V 71" fill="none" stroke="url(#' + id + ')" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M20 24.5 H 43 Q 60 24.5 60 41 V 67" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="3" stroke-linecap="round"/>' +
      '<ellipse cx="26" cy="30" rx="4.4" ry="4.9" fill="#fffdf7"/>' +
      '<ellipse cx="40" cy="30" rx="4.4" ry="4.9" fill="#fffdf7"/>' +
      '<circle cx="27" cy="30.8" r="2.2" fill="#241a12"/>' +
      '<circle cx="41" cy="30.8" r="2.2" fill="#241a12"/>' +
      '<circle cx="27.9" cy="29.8" r=".8" fill="#fff"/>' +
      '<circle cx="41.9" cy="29.8" r=".8" fill="#fff"/>' +
      '<path d="M30 36.4 q 3.2 2.6 6.4 0" fill="none" stroke="#4a1710" stroke-width="1.5" stroke-linecap="round"/>' +
      '<ellipse cx="17.4" cy="34.4" rx="2.6" ry="1.8" fill="#e88b7c" opacity=".45"/>' +
      '<ellipse cx="47.6" cy="34.4" rx="2.6" ry="1.8" fill="#e88b7c" opacity=".45"/>' +
      '<path d="M16.5 17.5 H 33 L 34.5 22.5 H 15 Z" fill="#26262e"/>' +
      '<path d="M13.5 17.2 H 35.5" stroke="#3b3b46" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M14 15.4 H 7.4" stroke="#26262e" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M34 15.4 H 40.6" stroke="#26262e" stroke-width="2.6" stroke-linecap="round"/>' +
      '<ellipse cx="45" cy="81" rx="5.2" ry="2.6" fill="#2a1a10"/>' +
      '<ellipse cx="55" cy="81" rx="5.2" ry="2.6" fill="#2a1a10"/>' +
    '</g>' +
    '<g class="work-tool">' + brushArt(58, 66, -28) + '</g>' +
    '</svg>';
}

/* --- 동료 피클 · 재이 · 시운 · 게스트 --- */
function pickleSvg(p) {
  var id = artId('pk');
  var c = (p && p.color) || '#1f6f66';
  var mark = (p && p.mark) ? String(p.mark) : '·';
  var tool = p && p.id === 'jaei' ? 'fan' : (p && p.id === 'guest1' ? 'brush' : (p && p.id === 'guest2' ? 'scroll' : ''));
  var prop = '';
  if (tool === 'fan') {
    prop = '<g class="work-tool" transform="translate(53,52) rotate(-12)">' +
      '<path d="M0 0 L -16 -11 A 19 19 0 0 1 14 -7 Z" fill="#f7ead0" stroke="#8a6a48" stroke-width="1"/>' +
      '<path d="M0 0 L -10 -8 M0 0 L -3 -11 M0 0 L 5 -10 M0 0 L 11 -8" stroke="#b39a70" stroke-width=".8"/>' +
      '</g>';
  } else if (tool === 'brush') {
    prop = '<g class="work-tool">' + brushArt(52, 62, -22) + '</g>';
  } else if (tool === 'scroll') {
    prop = '<g class="work-tool" transform="translate(50,54) rotate(10)">' +
      '<rect x="-5" y="-16" width="11" height="18" rx="4" fill="#f7ecd2" stroke="#8a6a48" stroke-width="1"/>' +
      '<path d="M-5 -6 H 6" stroke="#c9a227" stroke-width="1.4"/>' +
      '</g>';
  }
  return svgOpen(64, 86) +
    '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + shade(c, 0.32) + '"/>' +
      '<stop offset=".5" stop-color="' + c + '"/>' +
      '<stop offset="1" stop-color="' + shade(c, -0.32) + '"/>' +
    '</linearGradient></defs>' +
    '<g class="body-grp">' +
      '<ellipse cx="32" cy="82" rx="17" ry="3" fill="rgba(60,35,10,.2)"/>' +
      '<path d="M32 18 C 44 18 50 27 50 38 C 50 42 52 44 52 50 C 52 64 44 79 32 79 C 20 79 12 64 12 50 C 12 44 14 42 14 38 C 14 27 20 18 32 18 Z" fill="url(#' + id + ')"/>' +
      '<path d="M21 31 C 23 24 29 20 34 20" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M16 49 q -7 5 -5 12" fill="none" stroke="' + shade(c, -0.14) + '" stroke-width="6.4" stroke-linecap="round"/>' +
      '<path d="M48 49 q 7 5 5 12" fill="none" stroke="' + shade(c, -0.14) + '" stroke-width="6.4" stroke-linecap="round"/>' +
      '<circle cx="11.4" cy="63" r="3.5" fill="' + shade(c, 0.12) + '"/>' +
      '<circle cx="52.6" cy="63" r="3.5" fill="' + shade(c, 0.12) + '"/>' +
      '<circle cx="17" cy="46" r="1.6" fill="rgba(255,255,255,.35)"/>' +
      '<circle cx="14.6" cy="56" r="1.2" fill="rgba(0,0,0,.16)"/>' +
      '<circle cx="49" cy="50" r="1.4" fill="rgba(0,0,0,.16)"/>' +
      '<path d="M32 18 C 31 11 35 6.5 41 7.5 C 40 14 36.5 17 32 18 Z" fill="#4f8f4a"/>' +
      '<path d="M32 18 v-5.5" stroke="#3d7a3a" stroke-width="1.5" stroke-linecap="round"/>' +
      '<ellipse cx="25" cy="36" rx="4.2" ry="4.7" fill="#fffdf7"/>' +
      '<ellipse cx="39" cy="36" rx="4.2" ry="4.7" fill="#fffdf7"/>' +
      '<circle cx="25.8" cy="36.7" r="2.1" fill="#241a12"/>' +
      '<circle cx="39.8" cy="36.7" r="2.1" fill="#241a12"/>' +
      '<circle cx="26.6" cy="35.8" r=".7" fill="#fff"/>' +
      '<circle cx="40.6" cy="35.8" r=".7" fill="#fff"/>' +
      '<path d="M29 45 q 3 2.4 6 0" fill="none" stroke="#20160f" stroke-width="1.4" stroke-linecap="round"/>' +
      '<ellipse cx="17.6" cy="41" rx="2.4" ry="1.7" fill="#e88b7c" opacity=".5"/>' +
      '<ellipse cx="46.4" cy="41" rx="2.4" ry="1.7" fill="#e88b7c" opacity=".5"/>' +
      '<circle cx="32" cy="62" r="8.6" fill="rgba(255,253,247,.9)" stroke="rgba(0,0,0,.18)" stroke-width=".8"/>' +
      '<text x="32" y="66" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2a2018">' + esc(mark) + '</text>' +
      '<ellipse cx="26" cy="80" rx="4.6" ry="2.4" fill="#2a1a10"/>' +
      '<ellipse cx="38" cy="80" rx="4.6" ry="2.4" fill="#2a1a10"/>' +
    '</g>' + prop +
    '</svg>';
}

function figureSvg(p) {
  if (!p) return '';
  if (p.id === 'master') return kingSvg();
  if (p.id === 'sosin') return sosinSvg(p);
  return pickleSvg(p);
}

/* --- 지붕 --- */
function roofSvg() {
  var id = artId('rf');
  var ribs = '';
  for (var i = 0; i < 21; i++) {
    var x = 84 + i * 7.6;
    ribs += '<path d="M' + x.toFixed(1) + ' 22 L' + (x - 5).toFixed(1) + ' 58" stroke="rgba(255,255,255,.07)" stroke-width="1.7"/>';
  }
  var tiles = '';
  for (var j = 0; j < 10; j++) {
    var tx = 20 + j * 30;
    tiles += '<path d="M' + tx + ' 63 q 6 -3.4 12 0" stroke="rgba(16,16,22,.5)" stroke-width="1.5" fill="none"/>';
  }
  return '<svg class="roof-svg" viewBox="0 0 320 88" preserveAspectRatio="xMidYMax meet" aria-hidden="true">' +
    '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#62626e"/><stop offset=".42" stop-color="#3d3d47"/><stop offset="1" stop-color="#1d1d27"/>' +
    '</linearGradient></defs>' +
    '<path d="M3 60 C 44 55 58 26 84 20 L 236 20 C 262 26 276 55 317 60 L 310 69 C 270 63 50 63 10 69 Z" fill="url(#' + id + ')" stroke="#12121a" stroke-width="1.2" stroke-linejoin="round"/>' +
    ribs + tiles +
    '<path d="M82 20 C 104 12 216 12 238 20" stroke="#79798c" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<path d="M82 20 c -5 -4.5 -9 -3 -11 1" stroke="#79798c" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<path d="M238 20 c 5 -4.5 9 -3 11 1" stroke="#79798c" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<path d="M10 69 C 50 63 270 63 310 69 L 307 76 C 270 70 50 70 13 76 Z" fill="#1f5c53"/>' +
    '<path d="M10 69 C 50 63 270 63 310 69" fill="none" stroke="#c9a227" stroke-width="1" opacity=".5"/>' +
    '<g>' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
      var bx = 22 + n * 30;
      return '<rect x="' + bx + '" y="69.6" width="10" height="3.4" fill="' + (n % 2 ? '#8c3a30' : '#c9a227') + '" opacity=".75"/>';
    }).join('') + '</g>' +
    '</svg>';
}

/* --- 방 안쪽 그림 --- */
function sceneSvg(id) {
  var k = id;
  var defs = '<defs>' +
    '<linearGradient id="wall-' + k + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf8ee"/><stop offset=".7" stop-color="#f3e4c7"/><stop offset="1" stop-color="#e7d1ab"/></linearGradient>' +
    '<linearGradient id="wood-' + k + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#956a3d"/><stop offset=".5" stop-color="#704827"/><stop offset="1" stop-color="#4a2c14"/></linearGradient>' +
    '<linearGradient id="floor-' + k + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d5aa74"/><stop offset=".5" stop-color="#bb8853"/><stop offset="1" stop-color="#95633a"/></linearGradient>' +
    '<linearGradient id="silk-' + k + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#43857a"/><stop offset="1" stop-color="#1b4750"/></linearGradient>' +
    '<linearGradient id="sky-' + k + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f2e6"/><stop offset=".62" stop-color="#f4f0da"/><stop offset="1" stop-color="#eee0c2"/></linearGradient>' +
    '<radialGradient id="glow-' + k + '"><stop offset="0" stop-color="#ffe8ad" stop-opacity=".85"/><stop offset="1" stop-color="#ffe8ad" stop-opacity="0"/></radialGradient>' +
    '</defs>'

  var floorY = (k === 'hall') ? 118 : 136;
  var floor = '<rect x="0" y="' + floorY + '" width="320" height="' + (200 - floorY) + '" fill="url(#floor-' + k + ')"/>' +
    '<path d="M0 ' + (floorY + 1) + ' H320" stroke="#7a5228" stroke-width="2.4" opacity=".42"/>' +
    '<path d="M0 ' + (floorY + 15) + ' H320" stroke="rgba(78,44,14,.13)" stroke-width="1.2"/>' +
    '<path d="M0 ' + (floorY + 28) + ' H320" stroke="rgba(78,44,14,.17)" stroke-width="1.6"/>' +
    '<path d="M0 ' + (floorY + 41) + ' H320" stroke="rgba(78,44,14,.2)" stroke-width="2"/>' +
    '<rect x="0" y="188" width="320" height="12" fill="#4b2e14" opacity=".42"/>' +
    '<rect x="0" y="' + floorY + '" width="320" height="5" fill="#fff" opacity=".14"/>';

  var bands = '';
  for (var i = 0; i < 27; i++) {
    bands += '<rect x="' + (i * 12) + '" y="8" width="6" height="4.4" fill="' + (i % 2 ? '#2c6a61' : '#2b4a6b') + '"/>';
  }

  var frame = '<rect x="3" y="4" width="17" height="' + (floorY + 11) + '" rx="2" fill="url(#wood-' + k + ')"/>' +
    '<rect x="300" y="4" width="17" height="' + (floorY + 11) + '" rx="2" fill="url(#wood-' + k + ')"/>' +
    '<rect x="0" y="' + (floorY + 11) + '" width="23" height="8" rx="2" fill="#dccfb4"/>' +
    '<rect x="297" y="' + (floorY + 11) + '" width="23" height="8" rx="2" fill="#dccfb4"/>' +
    '<rect x="0" y="5" width="320" height="7" fill="#4a2c15"/>' +
    '<g opacity=".8">' + bands + '</g>';
  var railing = '';
  for (var rI = 0; rI < 14; rI++) {
    railing += '<rect x="' + (10 + rI * 22.5) + '" y="100" width="3.6" height="' + (floorY - 100) + '" rx="1.6" fill="#7a4b23"/>';
  }

  var lanterns = lanternArt(k, 40, 8) + lanternArt(k, 280, 8);
  var wall = '<rect x="0" y="0" width="320" height="140" fill="url(#wall-' + k + ')"/>' +
    '<rect x="0" y="0" width="320" height="26" fill="#2b1a0b" opacity=".3"/>';
  var art = '';
  var fore = '';

  if (k === 'throne') {
    var screen = '';
    for (var s = 0; s < 5; s++) {
      var sx = 82 + s * 31;
      screen += '<rect x="' + sx + '" y="32" width="29.5" height="98" rx="1.5" fill="url(#silk-' + k + ')" stroke="#c9a227" stroke-width="0.9"/>' +
        '<path d="M' + (sx + 29.5) + ' 32 V 130" stroke="rgba(20,40,45,.45)" stroke-width="1.6"/>' +
        '<path d="M' + (sx + 5) + ' 118 q 5 -7 11 0 t 11 0" fill="none" stroke="#e8c860" stroke-width="1" opacity=".35"/>';
    }
    screen += '<circle cx="160" cy="58" r="11" fill="#e8c860" opacity=".45"/>' +
      '<circle cx="160" cy="58" r="11" fill="none" stroke="#f6e6b4" stroke-width="1" opacity=".7"/>' +
      '<path d="M146 110 q 14 -22 28 0" fill="none" stroke="#f6e6b4" stroke-width="1.6" opacity=".45"/>';
    art = wall + screen +
      '<rect x="140" y="74" width="40" height="62" rx="4" fill="#6d150f"/>' +
      '<rect x="144" y="78" width="32" height="56" rx="3" fill="#a3261d"/>' +
      '<circle cx="160" cy="90" r="7" fill="#e8c860" opacity=".92"/>' +
      '<path d="M152 106 q 8 -6 16 0" fill="none" stroke="#e8c860" stroke-width="1.2" opacity=".55"/>' +
      '<rect x="134" y="122" width="52" height="7" rx="2" fill="#7d1a13"/>' +
      '<rect x="131" y="131" width="58" height="6" rx="2" fill="#521009"/>' +
      '<rect x="134" y="137" width="52" height="4" rx="2" fill="#c9a227" opacity=".9"/>' +
      '<rect x="238" y="110" width="56" height="6" rx="2" fill="#7a4b23"/>' +
      '<rect x="242" y="116" width="4" height="20" fill="#5a3519"/>' +
      '<rect x="286" y="116" width="4" height="20" fill="#5a3519"/>' +
      '<rect x="250" y="102" width="24" height="8" rx="1" fill="#fbf3df"/>' +
      '<path d="M284 100 v10" stroke="#8a6a48" stroke-width="2"/>' +
      '<ellipse cx="64" cy="128" rx="11" ry="6" fill="#c9a227"/>' +
      '<rect x="59" y="118" width="10" height="5" rx="1" fill="#8a6a48"/>';
  } else if (k === 'secretariat') {
    var shelf = '<rect x="206" y="26" width="80" height="108" rx="2" fill="#5c3a1e"/>';
    for (var sh = 0; sh < 3; sh++) {
      var sy = 34 + sh * 34;
      shelf += '<rect x="210" y="' + sy + '" width="72" height="28" fill="#3f2811"/>';
      for (var b = 0; b < 8; b++) {
        var bc = ['#a3261d', '#26456b', '#1f6f66', '#7a5a12', '#8c6a3a'][(sh + b) % 5];
        shelf += '<rect x="' + (214 + b * 8.4).toFixed(1) + '" y="' + (sy + 6 + (b % 3)) + '" width="6" height="' + (18 - (b % 3) * 2) + '" rx="1" fill="' + bc + '"/>';
      }
    }
    art = wall +
      doorArt(118, 26, 84, 72) +
      '<rect x="44" y="30" width="48" height="94" fill="#fffdf2" stroke="#c9b58c"/>' +
      '<rect x="41" y="26" width="54" height="4" rx="2" fill="#6d4526"/>' +
      '<path d="M54 44 v64 M64 44 v70 M74 44 v60 M84 44 v66" stroke="rgba(42,32,24,.32)" stroke-width="2"/>' +
      '<rect x="76" y="100" width="9" height="9" fill="#a3261d" opacity=".8"/>' +
      '<rect x="104" y="102" width="112" height="7" rx="2" fill="#7a4b23"/>' +
      '<rect x="108" y="109" width="5" height="26" fill="#5a3519"/>' +
      '<rect x="207" y="109" width="5" height="26" fill="#5a3519"/>' +
      '<rect x="116" y="94" width="26" height="8" rx="1" fill="#fbf3df"/>' +
      '<ellipse cx="156" cy="98" rx="8" ry="4.5" fill="#3d3d44"/>' +
      '<rect x="176" y="84" width="13" height="16" rx="2" fill="#f0e2c6" stroke="#8a6a48"/>' +
      '<path d="M180 84 v-9 M185 84 v-11" stroke="#8a6a48" stroke-width="2"/>' +
      shelf;
  } else if (k === 'hall') {
    art = '<rect x="0" y="0" width="320" height="' + floorY + '" fill="url(#sky-' + k + ')"/>' +
      '<path d="M0 66 C 46 54 96 68 148 58 C 200 48 250 66 320 56 L320 104 L0 104 Z" fill="#dbe4d6" opacity=".8"/>' +
      '<path d="M0 82 C 58 68 118 82 176 74 C 236 66 286 82 320 76 L320 110 L0 110 Z" fill="#c3d3bd" opacity=".9"/>' +
      '<path d="M0 95 C 70 87 130 97 200 91 C 260 86 300 93 320 90 L320 110 L0 110 Z" fill="#a9bda4" opacity=".85"/>' +
      '<rect x="0" y="104" width="320" height="14" fill="#e8d8b6"/>' +
      '<path d="M0 104 H320" stroke="#c9b48c" stroke-width="2"/>' +
      '<g opacity=".55">' +
        '<path d="M40 96 q 8 -6 16 0" fill="none" stroke="#9fb59b" stroke-width="1.4"/>' +
        '<path d="M250 92 q 9 -7 18 0" fill="none" stroke="#9fb59b" stroke-width="1.4"/>' +
      '</g>' +
      '<rect x="6" y="98" width="308" height="5" rx="2" fill="#8a5a2c"/>' +
      railing;
    fore = '<rect x="238" y="128" width="58" height="6" rx="2" fill="#8a5a2c"/>' +
      '<rect x="242" y="134" width="4" height="14" fill="#6d4520"/>' +
      '<rect x="288" y="134" width="4" height="14" fill="#6d4520"/>' +
      '<path d="M256 122 q 0 -8 8 -8 q 8 0 8 8 z" fill="#f7ecd6" stroke="#8a6a48" stroke-width=".9"/>' +
      '<path d="M272 116 l 6 -3" stroke="#8a6a48" stroke-width="1.5"/>' +
      '<ellipse cx="247" cy="125" rx="3.6" ry="2" fill="#f0e6cc" stroke="#8a6a48" stroke-width=".6"/>' +
      '<ellipse cx="285" cy="125" rx="3.6" ry="2" fill="#f0e6cc" stroke="#8a6a48" stroke-width=".6"/>';
  } else {
    var libShelf = '';
    [36, 208].forEach(function (bx) {
      libShelf += '<rect x="' + bx + '" y="26" width="76" height="108" rx="2" fill="#5c3a1e"/>';
      for (var sh2 = 0; sh2 < 3; sh2++) {
        var sy2 = 34 + sh2 * 34;
        libShelf += '<rect x="' + (bx + 4) + '" y="' + sy2 + '" width="68" height="28" fill="#3f2811"/>';
        for (var b2 = 0; b2 < 7; b2++) {
          var bc2 = ['#a3261d', '#26456b', '#1f6f66', '#7a5a12', '#8c6a3a'][(sh2 + b2) % 5];
          libShelf += '<rect x="' + (bx + 8 + b2 * 8.6).toFixed(1) + '" y="' + (sy2 + 6 + (b2 % 3)) + '" width="6" height="' + (18 - (b2 % 3) * 2) + '" rx="1" fill="' + bc2 + '"/>';
        }
      }
    });
    art = wall + doorArt(128, 24, 76, 76) + libShelf +
      '<rect x="118" y="104" width="86" height="6" rx="2" fill="#7a4b23"/>' +
      '<rect x="122" y="110" width="5" height="24" fill="#5a3519"/>' +
      '<rect x="195" y="110" width="5" height="24" fill="#5a3519"/>' +
      '<path d="M130 104 L 143 97 L 156 104 L 156 107 L 143 100 L 130 107 Z" fill="#fbf3df" stroke="#b9a06f" stroke-width=".7"/>' +
      '<ellipse cx="172" cy="100" rx="7" ry="4" fill="#3d3d44"/>' +
      '<rect x="184" y="90" width="11" height="14" rx="2" fill="#f0e2c6" stroke="#8a6a48"/>';
  }

  return '<svg class="scene" viewBox="0 0 320 200" aria-hidden="true" focusable="false">' + defs + art + floor + fore + frame + lanterns + '</svg>';
}

function doorArt(x, y, w, h) {
  var bars = '';
  var i;
  for (i = 1; i < 5; i++) {
    bars += '<path d="M' + x + ' ' + (y + (h / 5) * i).toFixed(1) + ' H ' + (x + w) + '" stroke="#8a6a48" stroke-width="1.2" opacity=".55"/>';
  }
  for (i = 1; i < 4; i++) {
    bars += '<path d="M' + (x + (w / 4) * i).toFixed(1) + ' ' + y + ' V ' + (y + h) + '" stroke="#8a6a48" stroke-width="1.2" opacity=".55"/>';
  }
  return '<g>' +
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#6d4526" rx="1"/>' +
    '<rect x="' + (x + 3) + '" y="' + (y + 3) + '" width="' + (w - 6) + '" height="' + (h - 6) + '" fill="#fbf3df" rx="1"/>' +
    bars +
    '<path d="M' + (x + w / 2) + ' ' + y + ' V ' + (y + h) + '" stroke="#6d4526" stroke-width="2.4"/>' +
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="none" stroke="#4a2c15" stroke-width="2.4" rx="1"/>' +
    '</g>';
}

function lanternArt(k, x, y) {
  return '<g transform="translate(' + x + ',' + y + ')">' +
    '<circle cx="0" cy="30" r="24" fill="url(#glow-' + k + ')"/>' +
    '<path d="M0 0 V9" stroke="#4a2c15" stroke-width="1.4"/>' +
    '<rect x="-8" y="9" width="16" height="4" rx="1.5" fill="#3a2412"/>' +
    '<rect x="-7.5" y="13" width="15" height="18" rx="5.5" fill="#b83a2c"/>' +
    '<rect x="-3.4" y="13" width="6.8" height="18" fill="#f7e0ac" opacity=".6"/>' +
    '<rect x="-8.5" y="31" width="17" height="3.2" rx="1.6" fill="#3a2412"/>' +
    '<path d="M0 34 v5" stroke="#c9a227" stroke-width="1.6"/>' +
    '</g>';
}

/* ------------------------------ 화면 ------------------------------ */

const App = (function () {
  let state = { chat: {}, board: {}, memos: {}, pickles: {}, tokens: {} };
  let mode = 'local';
  let active = loadActive();
  let aiBusy = false;
  let chatPinned = true;

  function boot() {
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
      if (!raw) return null;
      return JSON.parse(raw);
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
    renderPalace();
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

  function lastChat() {
    const list = chatList();
    return list.length ? list[list.length - 1] : null;
  }
  function clipText(s, n) {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length > n ? (t.slice(0, n) + '…') : t;
  }

  function renderPalace() {
    const grid = $('#hallGrid');
    if (!grid) return;
    const latest = lastChat();
    const html = ROOMS.map(function (r) {
      const people = peopleIn(r.id);
      let badge = '';
      let foot = '';
      if (r.id === 'throne') {
        const open = boardList().filter(function (b) { return b.status === 'open'; }).length;
        badge = '어명 ' + open;
        const bs = boardList();
        foot = bs.length ? ('최근 어명 · ' + bs[0].title) : '아직 내려진 어명이 없습니다';
      } else if (r.id === 'secretariat') {
        const w = people.filter(function (p) { return p.status === 'working'; }).length;
        badge = '집무 ' + w;
        foot = people.length ? ('출근 ' + w + '명 · 대기 ' + (people.length - w) + '명') : '아직 출근한 피클이 없습니다';
      } else if (r.id === 'hall') {
        badge = '대화 ' + chatList().length;
        foot = latest ? ('최근 · ' + (latest.who === 'master' ? '전하' : ((state.pickles[latest.who] || {}).name || '비서')) + ': ' + latest.text) : '아직 오간 말씀이 없습니다';
      } else {
        const bs = boardList();
        const doing = bs.filter(function (b) { return b.status === 'doing'; }).length;
        const done = bs.filter(function (b) { return b.status === 'done'; }).length;
        badge = '남은 일 ' + bs.filter(function (b) { return b.status !== 'done'; }).length;
        foot = bs.length ? ('진행 ' + doing + ' · 완료 ' + done + ' · 최근 ' + bs[0].title) : '보드가 비어 있습니다';
      }
      const aria = r.name + ' ' + r.hanja + ' · ' + badge + ' · ' + foot;
      return '<button class="hall' + (active === r.id ? ' active' : '') + '" type="button" data-room="' + r.id + '" aria-pressed="' + (active === r.id) + '" aria-label="' + esc(aria) + '">' +
        roofSvg() +
        '<span class="hall-body">' +
        '<span class="scene-clip">' + sceneSvg(r.id) + '</span>' +
        '<span class="plaque">' + (r.short || r.name) + ' <i>' + r.hanja + '</i></span>' +
        '<span class="badge">' + esc(badge) + '</span>' +
        '</span></button>';
    }).join('');
    grid.innerHTML = html;
    syncActors();
  }

  /* --- 아바타 배치 --- */
  function syncActors() {
    const stage = $('#palace');
    const layer = $('#stageActors');
    if (!stage || !layer) return;
    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 20) return;

    const latest = lastChat();
    const targets = [];

    targets.push({
      id: 'master',
      room: active,
      status: active === 'throne' ? 'working' : 'idle',
      msg: !!(latest && latest.who === 'master'),
      text: (latest && latest.who === 'master') ? clipText(latest.text, 24) : (active === 'throne' ? '집무 중' : '거동 중'),
      title: '현수 전하 · ' + (active === 'throne' ? '집무 중' : '거동 중'),
      sig: 'master',
      svg: kingSvg()
    });

    pickles().forEach(function (p) {
      const home = ROOM_MAP[p.home] ? p.home : 'hall';
      const isMsg = !!(latest && latest.who === p.id);
      targets.push({
        id: p.id,
        room: home,
        status: p.status || 'idle',
        msg: isMsg,
        text: isMsg ? clipText(latest.text, 24) : statusLabel(p.status),
        title: p.name + ' · ' + statusLabel(p.status),
        sig: p.id + '|' + (p.mark || '') + '|' + (p.color || ''),
        svg: figureSvg(p)
      });
    });

    const byRoom = {};
    targets.forEach(function (t) { (byRoom[t.room] = byRoom[t.room] || []).push(t); });
    const spots = {};
    Object.keys(byRoom).forEach(function (roomId) {
      const bodyEl = $('.hall[data-room="' + roomId + '"] .scene-clip');
      if (!bodyEl) return;
      const b = bodyEl.getBoundingClientRect();
      const left = b.left - sRect.left;
      const cx = left + b.width / 2;
      const footY = b.top - sRect.top + b.height * 0.9;
      const arr = byRoom[roomId];
      const king = arr.filter(function (t) { return t.id === 'master'; })[0] || null;
      const others = arr.filter(function (t) { return t.id !== 'master'; });
      const offs = arr.map(function (t) {
        if (!king) {
          const i = others.indexOf(t);
          return i - (others.length - 1) / 2;
        }
        if (t.id === 'master') return 0;
        const i = others.indexOf(t);
        return (i % 2 === 0 ? 1 : -1) * (Math.floor(i / 2) + 1);
      });
      const hasMsg = arr.some(function (t) { return t.msg; });
      if (hasMsg) {
        arr.forEach(function (t) { if (!t.msg) t.text = ''; });
      }
      const maxOff = Math.max(1, Math.max.apply(null, offs.map(function (v) { return Math.abs(v); })));
      const ah = Math.max(32, Math.min(78, b.width * 0.24));
      const slot = Math.max(20, Math.min(64, (b.width * 0.27) / maxOff));
      arr.forEach(function (t, tIdx) {
        t.lift = tIdx % 2 ? 16 : 0;
        const minX = left + b.width * 0.16;
        const maxX = left + b.width * 0.84;
        spots[t.id] = {
          x: Math.max(minX, Math.min(maxX, cx + offs[tIdx] * slot)),
          y: footY,
          ah: ah
        };
      });
    });

    targets.forEach(function (t) {
      const pos = spots[t.id];
      if (!pos) return;
      applyActor(t, pos.x, pos.y, pos.ah);
    });

    Array.prototype.forEach.call(layer.children, function (el) {
      const id = el.getAttribute('data-pickle');
      const keep = targets.some(function (t) { return t.id === id; });
      if (!keep && el.parentNode) el.parentNode.removeChild(el);
    });
  }

  function applyActor(t, x, y, ah) {
    const layer = $('#stageActors');
    if (!layer) return;
    let el = layer.querySelector('[data-pickle="' + t.id + '"]');
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'actor enter';
      el.setAttribute('data-pickle', t.id);
      el.innerHTML = '<span class="bubble"></span><span class="fig">' + t.svg + '</span>';
      layer.appendChild(el);
      el.style.setProperty('--tx', x.toFixed(1) + 'px');
      el.style.setProperty('--ty', y.toFixed(1) + 'px');
      el.dataset.room = t.room;
      el.dataset.sig = t.sig || t.id;
      requestAnimationFrame(function () { el.classList.remove('enter'); });
    } else {
      if (el.dataset.sig !== (t.sig || t.id)) {
        const figBox = el.querySelector('.fig');
        if (figBox) figBox.innerHTML = t.svg;
        el.dataset.sig = t.sig || t.id;
      }
      if (el.dataset.room && el.dataset.room !== t.room) {
        el.classList.remove('walking');
        void el.offsetWidth;
        el.classList.add('walking');
        setTimeout(function () { el.classList.remove('walking'); }, 1150);
      }
      el.dataset.room = t.room;
      el.style.setProperty('--tx', x.toFixed(1) + 'px');
      el.style.setProperty('--ty', y.toFixed(1) + 'px');
    }
    el.classList.toggle('working', t.status === 'working');
    el.style.setProperty('--ah', ah.toFixed(1) + 'px');
    el.style.setProperty('--lift', ((t.lift || 0) + (t.msg ? 20 : 0)) + 'px');
    el.title = t.title;
    el.setAttribute('aria-label', t.title);
    const bub = el.querySelector('.bubble');
    if (bub) {
      bub.className = 'bubble ' + (t.msg ? 'msg' : ('status' + (t.status === 'working' ? ' w' : '')));
      bub.textContent = t.text;
    }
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
  function template(id) {
    if (id === 'hall') {
      return '' +
        '<div class="chat-wrap">' +
        '<div class="chat-list" id="chatList"></div>' +
        '<form class="composer" id="chatForm" autocomplete="off">' +
        '<input id="chatInput" type="text" maxlength="1000" placeholder="대청마루에 말씀을 올리시오…">' +
        '<button type="button" class="chip" id="aiToggle" aria-pressed="false">⚑ AI 비서</button>' +
        '<button type="submit" class="btn btn-primary">올리기</button>' +
        '</form>' +
        '<p class="hint">‘@’로 시작하면 AI 비서 소신이 답합니다. AI 열쇠는 ⚙️ 설정에서 넣으시오.</p>' +
        '</div>';
    }
    if (id === 'throne') {
      return '' +
        '<div class="desk">' +
        '<form class="composer" id="orderForm" autocomplete="off">' +
        '<input id="orderInput" type="text" maxlength="200" placeholder="예) 12월 고객 상담 카드 정리하여 올리라">' +
        '<button type="submit" class="btn btn-primary">어명 내리기</button>' +
        '</form>' +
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
        const p = mine ? { name: '전하', mark: '殿', color: '#b78a1e' } : (state.pickles[m.who] || { name: m.who, mark: '?', color: '#6b5a45' });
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
      html += '<div class="msg"><span class="avatar" style="--c:#a3261d"><span class="mark">ㄱ</span></span>' +
        '<div class="msg-body"><div class="msg-meta">소신 · 생각 중</div>' +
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
      Store.addChat({ who: 'sosin', text: reply, ai: true });
    } catch (err) {
      toast(err && err.message ? err.message : 'AI 응답을 받지 못했습니다');
    } finally {
      aiBusy = false;
      renderChat();
    }
  }

  /* --- 어전 --- */
  function renderDesk() {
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
        '<span class="staff-fig">' + figureSvg(p) + '<i class="dot ' + esc(p.status) + '"></i></span>' +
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
        return '<li class="slip' + (b.status === 'done' ? ' done' : '') + '">' +
          '<button class="slip-state ' + esc(b.status) + '" data-action="cycle" data-item="' + esc(b.id) + '">' + BOARD_LABEL[b.status] + '</button>' +
          '<span class="slip-title">' + esc(b.title) + '</span>' +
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
    $('#hallGrid').addEventListener('click', function (e) {
      const room = e.target.closest('[data-room]');
      if (room) openRoom(room.getAttribute('data-room'));
    });

    $('#stageActors').addEventListener('click', function (e) {
      const av = e.target.closest('[data-pickle]');
      if (!av) return;
      const id = av.getAttribute('data-pickle');
      if (id === 'master') { openRoom('throne'); return; }
      const p = state.pickles[id];
      if (!p) return;
      const next = p.status === 'working' ? 'idle' : 'working';
      Store.setPickle(id, { status: next });
      toast(p.name + ' · ' + (next === 'working' ? '집무를 시작합니다' : '대기로 돌아갑니다'));
    });

    let resizeTimer = null;
    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(syncActors, 120);
    });
    if (window.ResizeObserver && $('#palace')) {
      let roTimer = null;
      const ro = new ResizeObserver(function () {
        if (roTimer) clearTimeout(roTimer);
        roTimer = setTimeout(syncActors, 80);
      });
      ro.observe($('#palace'));
    }

    $('#openSettings').addEventListener('click', openSettings);
    $('#closeSettings').addEventListener('click', closeSettings);
    $('#settingsModal').addEventListener('click', function (e) {
      if (e.target === $('#settingsModal')) closeSettings();
    });
  }

  function openRoom(id) {
    if (!ROOM_MAP[id]) return;
    active = id;
    try { localStorage.setItem('josen.room.v1', id); } catch (e) { /* 무시 */ }
    renderPalace();
    renderPanelHead();
    $('#panelBody').innerHTML = template(id);
    renderPanelData();
    renderPalace();
    const panel = $('#panel');
    if (panel && window.innerWidth < 900) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function bindPanel() {
    const body = $('#panelBody');

    body.addEventListener('click', function (e) {
      const t = e.target;
      if (t.id === 'aiToggle') {
        const on = t.getAttribute('aria-pressed') === 'true';
        t.setAttribute('aria-pressed', on ? 'false' : 'true');
        t.classList.toggle('on', !on);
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
            Store.setBoard(id, { status: next });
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
        toast('어명이 내려졌습니다. 비서실로 전달되었습니다.');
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
    $('#dbUrl').value = c.url || '';
    $('#dbAuth').value = c.auth || '';
    const ai = readAI();
    $('#aiProvider').value = ai.provider;
    $('#aiKey').value = ai.key;
    $('#aiModel').value = ai.model;
    $('#aiModel').placeholder = AI_DEFAULTS[ai.provider];
    setStatus('dbStatus', c.url ? ('연결 설정됨 (' + (mode === 'fb' ? '실시간' : '한지') + ' 모드)') : '아직 설정하지 않았습니다 — 한지 모드로 동작 중', 'info');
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
      const url = $('#dbUrl').value.trim();
      if (!url) { setStatus('dbStatus', 'DB 주소를 넣어 주십시오', 'err'); return; }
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
      Store.useLocal();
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
      toast('AI 설정을 저장했습니다');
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
