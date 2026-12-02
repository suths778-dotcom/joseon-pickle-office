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
      '<path d="M50 54 C 66 54 76 65 79 82 L 85 109 Q 87 117 79 117 L 21 117 Q 13 117 15 109 L 21 82 C 24 65 34 54 50 54 Z" fill="url(#' + id + 'robe)"/>' +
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
      '<path d="M25 70 q-9 7 -7 18 q1 5 7 3 q6 -3 5 -13 z" fill="#a8281e"/>' +
      '<path d="M75 70 q9 7 7 18 q-1 5 -7 3 q-6 -3 -5 -13 z" fill="#a8281e"/>' +
      '<circle cx="21.5" cy="93.5" r="5.6" fill="url(#' + id + 'skin)"/>' +
      '<circle cx="78.5" cy="93.5" r="5.6" fill="url(#' + id + 'skin)"/>' +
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

/* --- 소신 · 빨간 ㄱ 피클 (2등신) --- */
function sosinSvg(p) {
  var id = artId('so');
  var c = (p && p.color) || '#a3261d';
  return svgOpen(100, 132) +
    '<defs>' +
      '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + shade(c, 0.3) + '"/>' +
        '<stop offset=".55" stop-color="' + c + '"/>' +
        '<stop offset="1" stop-color="' + shade(c, -0.32) + '"/>' +
      '</linearGradient>' +
    '</defs>' +
    '<g class="body-grp">' +
      '<ellipse class="foot foot-l" cx="69" cy="118" rx="8.4" ry="4.4" fill="#2a1a10"/>' +
      '<ellipse class="foot foot-r" cx="87" cy="118" rx="8.4" ry="4.4" fill="#2a1a10"/>' +
      '<path d="M75 66 q13 5 11 19" fill="none" stroke="' + shade(c, -0.16) + '" stroke-width="9" stroke-linecap="round"/>' +
      '<circle cx="85.5" cy="87" r="5" fill="' + shade(c, 0.1) + '"/>' +
      '<path d="M30 31 H 62 Q 78 31 78 47 V 95" fill="none" stroke="url(#' + id + ')" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M23 19.5 H 58" fill="none" stroke="rgba(255,255,255,.26)" stroke-width="4.4" stroke-linecap="round"/>' +
      '<path d="M92 52 V 84" fill="none" stroke="rgba(0,0,0,.13)" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M26 47 q-9 5 -9 14" fill="none" stroke="' + shade(c, -0.06) + '" stroke-width="9" stroke-linecap="round"/>' +
      '<circle cx="18.5" cy="63" r="4.8" fill="' + shade(c, 0.14) + '"/>' +
      '<g class="eyes">' +
        '<ellipse cx="30" cy="31" rx="8.6" ry="9.8" fill="#fffdf8"/>' +
        '<ellipse cx="51.5" cy="31" rx="8.6" ry="9.8" fill="#fffdf8"/>' +
        '<circle cx="30.6" cy="32.2" r="5.8" fill="#241a12"/>' +
        '<circle cx="52.1" cy="32.2" r="5.8" fill="#241a12"/>' +
        '<circle cx="28.2" cy="29" r="2.5" fill="#fff"/>' +
        '<circle cx="49.7" cy="29" r="2.5" fill="#fff"/>' +
        '<circle cx="32.6" cy="35" r="1.2" fill="#ffe6ef"/>' +
        '<circle cx="54.1" cy="35" r="1.2" fill="#ffe6ef"/>' +
      '</g>' +
      '<ellipse cx="17.6" cy="41.4" rx="5" ry="3.4" fill="#ff9aa8" opacity=".55"/>' +
      '<ellipse cx="59.4" cy="41.4" rx="5" ry="3.4" fill="#ff9aa8" opacity=".55"/>' +
      '<path d="M37.6 41 q2.4 2.6 4.8 0 q2.4 2.6 4.8 0" fill="none" stroke="#5a1a12" stroke-width="1.6" stroke-linecap="round"/>' +
      '<g>' +
        '<path d="M25 10 Q25 1 35 1 Q45 1 45 10 Z" fill="#2c2c37"/>' +
        '<rect x="22" y="8.4" width="26" height="4.6" rx="2.3" fill="#1d1d25"/>' +
        '<path d="M22 11 H 13" stroke="#1d1d25" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M48 11 H 57" stroke="#1d1d25" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M27 7 Q35 2.6 43 7" fill="none" stroke="#c9a227" stroke-width="1.1" opacity=".8"/>' +
        '<circle cx="35" cy="4.6" r="1.5" fill="#c9a227"/>' +
      '</g>' +
      '<g transform="translate(14,72) rotate(16)">' +
        '<rect x="-1.7" y="-30" width="3.4" height="22" rx="1.7" fill="#8a5a2c"/>' +
        '<path d="M-2.6 -8 h5.2 l1.6 9 h-8.4 z" fill="#33333c"/>' +
        '<rect x="-1.7" y="-11.6" width="3.4" height="3.6" fill="#c9a227"/>' +
      '</g>' +
    '</g>' +
    '<g class="work-tool">' + sparkArt(74, 20, 4.2) + sparkArt(90, 36, 3) + spellArt(58, 18) + '</g>' +
    '</svg>';
}

function spellArt(x, y) {
  return '<text x="' + x + '" y="' + y + '" font-size="9" fill="#f2c94c" opacity=".9">✦</text>';
}

/* --- 동료 피클 · 재이 · 시운 · 게스트 (2등신 SD) --- */
function pickleSvg(p) {
  var id = artId('pk');
  var c = (p && p.color) || '#1f6f66';
  var mark = (p && p.mark) ? String(p.mark) : '·';
  var prop = '';
  if (p && p.id === 'jaei') {
    prop = '<g transform="translate(84,84) rotate(-16)">' +
      '<path d="M0 0 L -16 -13 A 20.5 20.5 0 0 1 14 -9 Z" fill="#f7ead0" stroke="#8a6a48" stroke-width="1.1"/>' +
      '<path d="M0 0 L -10 -9 M0 0 L -3 -12 M0 0 L 5 -11 M0 0 L 11 -9" stroke="#b39a70" stroke-width=".9"/>' +
      '<path d="M0 0 L -2 -13" stroke="#a3261d" stroke-width="1.4"/>' +
      '<circle cx="0" cy="0" r="1.8" fill="#c9a227"/>' +
      '</g>';
  } else if (p && p.id === 'guest1') {
    prop = '<g transform="translate(15,86) rotate(12)">' +
      '<rect x="-1.7" y="-26" width="3.4" height="19" rx="1.7" fill="#8a5a2c"/>' +
      '<path d="M-2.6 -7 h5.2 l1.6 8.6 h-8.4 z" fill="#33333c"/>' +
      '<rect x="-1.7" y="-10.4" width="3.4" height="3.4" fill="#c9a227"/>' +
      '</g>';
  } else if (p && p.id === 'guest2') {
    prop = '<g transform="translate(85,86) rotate(-8)">' +
      '<rect x="-7" y="-15" width="14" height="21" rx="3.4" fill="#fbf3df" stroke="#8a6a48" stroke-width="1"/>' +
      '<path d="M-7 -8.5 H 7" stroke="#c9a227" stroke-width="1.5"/>' +
      '<path d="M-4 -3 H 4" stroke="#c9a227" stroke-width=".9" opacity=".7"/>' +
      '</g>';
  }
  return svgOpen(100, 132) +
    '<defs>' +
      '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + shade(c, 0.34) + '"/>' +
        '<stop offset=".52" stop-color="' + c + '"/>' +
        '<stop offset="1" stop-color="' + shade(c, -0.34) + '"/>' +
      '</linearGradient>' +
    '</defs>' +
    '<g class="body-grp">' +
      '<ellipse class="foot foot-l" cx="38" cy="121" rx="8" ry="4.4" fill="#2a1a10"/>' +
      '<ellipse class="foot foot-r" cx="62" cy="121" rx="8" ry="4.4" fill="#2a1a10"/>' +
      '<path d="M50 22 C 70 22 80 36 80 52 C 80 58 84 62 84 70 C 84 96 70 118 50 118 C 30 118 16 96 16 70 C 16 62 20 58 20 52 C 20 36 30 22 50 22 Z" fill="url(#' + id + ')"/>' +
      '<path d="M34 30 C 24 38 22 50 24 62" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M78 60 C 82 74 80 92 72 104" fill="none" stroke="rgba(0,0,0,.12)" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M50 22 C 48 12 54 5.5 62 7.5 C 60 17 56 21 50 22 Z" fill="#4f8f4a"/>' +
      '<path d="M50 22 v-8" stroke="#3d7a3a" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M20 78 q-8 6 -6 13" fill="none" stroke="' + shade(c, -0.1) + '" stroke-width="8.4" stroke-linecap="round"/>' +
      '<circle cx="13.4" cy="93" r="4.6" fill="' + shade(c, 0.16) + '"/>' +
      '<path d="M80 78 q8 6 6 13" fill="none" stroke="' + shade(c, -0.1) + '" stroke-width="8.4" stroke-linecap="round"/>' +
      '<circle cx="86.6" cy="93" r="4.6" fill="' + shade(c, 0.16) + '"/>' +
      '<g class="eyes">' +
        '<ellipse cx="40" cy="54" rx="9" ry="10.4" fill="#fffdf8"/>' +
        '<ellipse cx="60" cy="54" rx="9" ry="10.4" fill="#fffdf8"/>' +
        '<circle cx="41" cy="55.2" r="6.1" fill="#241a12"/>' +
        '<circle cx="61" cy="55.2" r="6.1" fill="#241a12"/>' +
        '<circle cx="38.4" cy="51.6" r="2.6" fill="#fff"/>' +
        '<circle cx="58.4" cy="51.6" r="2.6" fill="#fff"/>' +
        '<circle cx="43.4" cy="57.8" r="1.3" fill="#fff" opacity=".9"/>' +
        '<circle cx="63.4" cy="57.8" r="1.3" fill="#fff" opacity=".9"/>' +
      '</g>' +
      '<ellipse cx="26.6" cy="67.4" rx="5.6" ry="3.6" fill="#ef8a7c" opacity=".55"/>' +
      '<ellipse cx="73.4" cy="67.4" rx="5.6" ry="3.6" fill="#ef8a7c" opacity=".55"/>' +
      '<path d="M46 70 q4 4 8 0" fill="none" stroke="#20160f" stroke-width="1.7" stroke-linecap="round"/>' +
      '<circle cx="50" cy="95" r="9.4" fill="rgba(255,253,247,.94)" stroke="rgba(0,0,0,.16)" stroke-width=".8"/>' +
      '<text x="50" y="99.4" text-anchor="middle" font-size="11" font-weight="700" fill="#2a2018">' + esc(mark) + '</text>' +
    '</g>' +
    prop +
    '<g class="work-tool">' + sparkArt(82, 30, 3.8) + sparkArt(19, 34, 3) + '</g>' +
    '</svg>';
}

function figureSvg(p) {
  if (!p) return '';
  if (p.id === 'master') return kingSvg();
  if (p.id === 'sosin') return sosinSvg(p);
  return pickleSvg(p);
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
  var FLOOR_TOP = 0.742, FLOOR_BOT = 0.952, SIDE = 0.05;
  var ZONES = {
    throne:      { x: [0.40, 0.60], y: [0.00, 0.45] },
    secretariat: { x: [0.08, 0.29], y: [0.10, 0.85] },
    hall:        { x: [0.33, 0.67], y: [0.20, 0.95] },
    library:     { x: [0.71, 0.92], y: [0.10, 0.85] }
  };
  var LINES = {
    master: ['으음…', '어명을 살펴보자', '차 한 잔 오너라', '누구 없느냐?', '허허, 좋구나', '오늘도 바쁘도다'],
    working: ['열일 중이옵니다', '어명 살피는 중…', '곧 올리겠사옵니다', '잠시만 기다리시옵소서'],
    idle: ['전하, 부르셨사옵니까?', '차 한 잔 하시지요', '네, 들었사옵니다', '오늘도 평안하시옵니까']
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function measure() {
    if (!root) return;
    W = root.clientWidth || 0;
    H = root.clientHeight || 0;
  }

  function boot() {
    root = document.getElementById('palace');
    layer = document.getElementById('stageActors');
    if (!root || !layer) return;
    measure();
    try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduce = false; }
    root.addEventListener('click', onRootClick);
    var jb = document.getElementById('jumpBtn');
    if (jb) {
      jb.addEventListener('click', function (e) {
        e.stopPropagation();
        startJump(actors.master);
      });
    }
    lastT = nowMs();
    raf = requestAnimationFrame(tick);
  }

  function create(d) {
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'actor';
    el.setAttribute('data-actor', d.id);
    el.innerHTML =
      '<span class="shadow"></span>' +
      '<span class="body">' +
        '<span class="fig">' + d.svg + '</span>' +
        '<span class="bubble"></span>' +
      '</span>' +
      '<span class="name-tag"><i class="dot"></i><b>' + esc(d.name) + '</b></span>';
    layer.appendChild(el);
    var z = ZONES[d.room] || ZONES.hall;
    var a = {
      id: d.id, name: d.name, status: d.status, room: d.room,
      auto: true, holdUntil: 0,
      x: z.x[0] + Math.random() * (z.x[1] - z.x[0]),
      y: z.y[0] + Math.random() * (z.y[1] - z.y[0]),
      tx: 0, ty: 0, face: Math.random() < 0.5 ? -1 : 1,
      walking: false, jumpT: 0, jumpDur: 0.6, jumpY: 0,
      next: nowMs() + 600 + Math.random() * 2200,
      bubUntil: 0, blinkAt: nowMs() + 500 + Math.random() * 2000, blinkUntil: 0, blinkOn: false,
      h: 0, w: 0, sig: d.svg, el: el,
      fig: el.querySelector('.fig'),
      body: el.querySelector('.body'),
      bubble: el.querySelector('.bubble'),
      shadow: el.querySelector('.shadow'),
      dot: el.querySelector('.name-tag .dot'),
      nameEl: el.querySelector('.name-tag b'),
      eyes: null
    };
    a.tx = a.x; a.ty = a.y;
    setEyes(a);
    return a;
  }

  function setEyes(a) {
    a.eyes = a.fig.querySelector('.eyes');
    a.blinkOn = false;
    if (a.eyes) a.eyes.style.transform = '';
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
      if (a.room !== d.room) {
        a.room = d.room;
        if (a.auto && !a.walking) wanderOn(a);
      }
      if (a.sig !== d.svg) {
        a.sig = d.svg;
        a.fig.innerHTML = d.svg;
        setEyes(a);
      }
      a.el.setAttribute('aria-label', d.name + ' · ' + statusLabel(d.status));
      a.el.title = d.name + ' · ' + statusLabel(d.status);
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
    a.tx = clamp(x, 0.03, 0.97);
    a.ty = clamp(y, 0, 1);
    a.walking = true;
  }

  function wanderOn(a) {
    var z = ZONES[a.room] || ZONES.hall;
    goTo(a, z.x[0] + Math.random() * (z.x[1] - z.x[0]), z.y[0] + Math.random() * (z.y[1] - z.y[0]));
  }

  function startJump(a) {
    if (!a || a.jumpT > 0 || reduce) return;
    a.jumpT = 0.0001;
    a.jumpDur = 0.56 + Math.random() * 0.08;
  }

  function say(a, text, ms) {
    if (!a || !a.bubble) return;
    a.bubble.textContent = text;
    a.bubble.classList.add('show');
    a.bubUntil = nowMs() + (ms || 2600);
  }

  function react(id) {
    var a = actors[id];
    if (!a) return;
    startJump(a);
    var line;
    if (id === 'master') line = pick(['으음, 반갑도다', '내가 여기 있노라', '무슨 일이냐?', '하하, 좋구나']);
    else if (a.status === 'working') line = pick(['어명 살피는 중이옵니다', '열일 중이옵니다', '곧 올리겠사옵니다']);
    else line = pick(['전하, 부르셨사옵니까?', '말씀하시옵소서', '네, 들었사옵니다', '무엇을 도와드릴까요']);
    say(a, line, 2600);
    if (id !== 'master' && actors.master) a.face = actors.master.x < a.x ? -1 : 1;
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
    var nx = ((e.clientX - r.left) / r.width - SIDE) / (1 - SIDE * 2);
    var ny = ((e.clientY - r.top) / r.height - FLOOR_TOP) / (FLOOR_BOT - FLOOR_TOP);
    nx = clamp(nx, 0.03, 0.97);
    ny = clamp(ny, 0, 1);
    ripple(e.clientX - r.left, e.clientY - r.top);
    var a = actors.master;
    if (!a) return;
    a.holdUntil = nowMs() + 14000;
    a.face = nx < a.x ? -1 : 1;
    goTo(a, nx, ny);
  }

  function kingGoTo(roomId) {
    var a = actors.master;
    if (!a) return;
    var z = ZONES[roomId] || ZONES.hall;
    a.holdUntil = nowMs() + 9000;
    goTo(a, (z.x[0] + z.x[1]) / 2 + (Math.random() - 0.5) * 0.06, Math.min(0.9, (z.y[0] + z.y[1]) / 2 + 0.2));
  }

  function step(a, t, dt) {
    /* 깜박임 */
    if (a.eyes) {
      if (a.blinkOn) {
        if (t > a.blinkUntil) {
          a.eyes.style.transform = '';
          a.blinkOn = false;
          a.blinkAt = t + 2400 + Math.random() * 3400;
        }
      } else if (t > a.blinkAt) {
        a.eyes.style.transform = 'scaleY(.1)';
        a.blinkOn = true;
        a.blinkUntil = t + 120;
      }
    }

    /* 걷기 */
    if (a.walking) {
      var dx = a.tx - a.x, dy = a.ty - a.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var sp = (a.id === 'master' ? 0.30 : 0.115) * dt;
      if (dist <= sp || dist < 0.0035) {
        a.x = a.tx; a.y = a.ty; a.walking = false;
        a.next = t + (t < a.holdUntil ? 2200 : 900 + Math.random() * 2800);
      } else {
        a.x += dx / dist * sp;
        a.y += dy / dist * sp;
        if (Math.abs(dx) > 0.004) a.face = dx < 0 ? -1 : 1;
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
    }

    /* 자율 행동 */
    if (!a.walking && a.jumpT === 0 && !reduce && t > a.next) {
      if (t < a.holdUntil) {
        a.next = t + 1200;
      } else {
        var r = Math.random();
        if (r < 0.5) {
          wanderOn(a);
          a.next = t + 2000;
        } else if (r < 0.64) {
          startJump(a);
          a.next = t + 1500 + Math.random() * 1800;
        } else if (r < 0.8) {
          if (a.id === 'master') say(a, pick(LINES.master), 2400);
          else if (a.status === 'working') say(a, pick(LINES.working), 2400);
          else say(a, pick(LINES.idle), 2400);
          a.next = t + 4200 + Math.random() * 2600;
        } else {
          a.face = Math.random() < 0.5 ? -1 : 1;
          a.next = t + 1600 + Math.random() * 2600;
        }
      }
    }
  }

  function draw(a) {
    var s = 0.80 + 0.30 * a.y;
    var base = Math.min(H * 0.235, 132);
    var h = Math.max(26, base * s);
    var w = h * 0.76;
    var px = W * (SIDE + a.x * (1 - SIDE * 2));
    var py = H * (FLOOR_TOP + a.y * (FLOOR_BOT - FLOOR_TOP));
    a.h = h; a.w = w;
    if (!a._h || Math.abs(a._h - h) > 0.4) {
      a.el.style.width = w.toFixed(1) + 'px';
      a.el.style.height = h.toFixed(1) + 'px';
      a._h = h;
    }
    a.el.style.transform = 'translate3d(' + (px - w / 2).toFixed(1) + 'px,' + (py - h).toFixed(1) + 'px,0)';
    a.el.style.zIndex = String(100 + Math.round(a.y * 200));
    a.body.style.transform = 'translateY(' + (-a.jumpY).toFixed(1) + 'px)';
    a.fig.style.transform = 'scaleX(' + a.face + ')';
    var k = Math.max(0.32, 1 - a.jumpY / (h * 1.45));
    a.shadow.style.transform = 'translate(-50%,50%) scale(' + k.toFixed(3) + ')';
    a.shadow.style.opacity = (0.58 * Math.max(0.25, 1 - a.jumpY / (h * 1.7))).toFixed(3);
    if (a._walk !== a.walking) { a.el.classList.toggle('walking', a.walking); a._walk = a.walking; }
    var working = a.status === 'working';
    if (a._work !== working) {
      a.el.classList.toggle('working', working);
      a._work = working;
      a.dot.className = 'dot ' + (working ? 'working' : (a.status || 'idle'));
    }
    var idle = !a.walking && !working;
    if (a._idle !== idle) { a.el.classList.toggle('idle', idle); a._idle = idle; }
    a.el.classList.toggle('master', a.id === 'master');
  }

  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (!W || !H) measure();
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016;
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
    say: say
  };
})();
