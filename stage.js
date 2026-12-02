var Stage = (function () {
  var root = null, layer = null;
  var W = 0, H = 0;
  var actors = {};
  var lastT = 0, raf = null;
  var reduce = false;
  var FLOOR_TOP = 0.742, FLOOR_BOT = 0.952, SIDE = 0.05;
  var SEAT = { x: 600, y: 408 };
  var SEAT_FRAC = 0.833;
  var ZONES = {
    throne:      { x: [0.40, 0.60], y: [0.00, 0.42] },
    secretariat: { x: [0.06, 0.29], y: [0.10, 0.85] },
    hall:        { x: [0.30, 0.70], y: [0.20, 0.95] },
    library:     { x: [0.68, 0.94], y: [0.10, 0.85] }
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
  function sepGapNow() { return clamp(W ? 74 / (W * 0.9) : 0.085, 0.085, 0.16); }

  function measure() {
    if (!root) return;
    W = root.clientWidth || 0;
    H = root.clientHeight || 0;
  }

  /* 무대 그림 좌표 → 화면 좌표 (preserveAspectRatio xMidYMax slice) */
  function artPoint(ax, ay) {
    var sc = Math.max(W / 1200, H / 640);
    return { x: (W - 1200 * sc) / 2 + ax * sc, y: (H - 640 * sc) + ay * sc, s: sc };
  }

  function baseHeight() { return Math.min(H * 0.26, W * 0.235, 152); }

  function boot() {
    root = document.getElementById('palace');
    layer = document.getElementById('stageActors');
    if (!root || !layer) return;
    measure();
    try { reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduce = false; }
    root.addEventListener('click', onRootClick);
    var jb = document.getElementById('jumpBtn');
    if (jb) jb.addEventListener('click', function (e) { e.stopPropagation(); startJump(actors.master, true); });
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
      '</span>' +
      '<span class="name-tag"><i class="dot"></i><b>' + esc(d.name) + '</b></span>';
    layer.appendChild(el);
    var z = ZONES[d.room] || ZONES.hall;
    var a = {
      id: d.id, name: d.name, status: d.status, room: d.room,
      seated: d.id === 'master', wantSeat: false, pointing: false,
      x: z.x[0] + Math.random() * (z.x[1] - z.x[0]),
      y: z.y[0] + Math.random() * (z.y[1] - z.y[0]),
      tx: 0, ty: 0, face: 1,
      walking: false, jumpT: 0, jumpDur: 0.6, jumpY: 0,
      next: nowMs() + 900 + Math.random() * 2200,
      returnAt: 0, bubUntil: 0,
      blinkAt: nowMs() + 500 + Math.random() * 2000, blinkUntil: 0, blinkOn: false,
      h: 0, w: 0, sig: d.sig, sigSeat: d.svgSeat ? 'seat' : '', el: el,
      body: el.querySelector('.body'),
      bubble: el.querySelector('.bubble'),
      shadow: el.querySelector('.shadow'),
      dot: el.querySelector('.name-tag .dot'),
      nameEl: el.querySelector('.name-tag b'),
      eyesList: [],
      pointTimer: null
    };
    if (a.seated) { a.x = 0.5; a.y = 0.02; }
    a.tx = a.x; a.ty = a.y;
    setEyes(a);
    return a;
  }

  function setEyes(a) {
    a.eyesList = Array.prototype.slice.call(a.el.querySelectorAll('.eyes'));
    a.blinkOn = false;
    a.eyesList.forEach(function (e) { e.style.transform = ''; });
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
    a.tx = clamp(x, 0.03, 0.97);
    a.ty = clamp(y, 0, 1);
    a.walking = true;
  }

  function wanderOn(a) {
    var z = ZONES[a.room] || ZONES.hall;
    goTo(a, z.x[0] + Math.random() * (z.x[1] - z.x[0]), z.y[0] + Math.random() * (z.y[1] - z.y[0]));
  }

  function startJump(a, force) {
    if (!a || a.jumpT > 0 || a.seated) return;
    if (reduce && !force) return;
    a.jumpT = 0.0001;
    a.jumpDur = 0.56 + Math.random() * 0.08;
  }

  function say(a, text, ms, force) {
    if (!a || !a.bubble) return;
    if (!force) {
      var t0 = nowMs();
      for (var oid in actors) {
        if (oid !== a.id && actors[oid].bubUntil > t0) return;
      }
    }
    a.bubble.textContent = text;
    a.bubble.classList.add('show');
    a.bubUntil = nowMs() + (ms || 2600);
  }

  /* 손가락 지시 */
  function command(targetId, line) {
    var a = actors.master;
    if (!a) return;
    a.pointing = true;
    a.el.classList.add('pointing');
    if (a.pointTimer) clearTimeout(a.pointTimer);
    a.pointTimer = setTimeout(function () {
      a.pointing = false;
      a.el.classList.remove('pointing');
    }, 1700);
    say(a, line || pick(LINES.order), 2200, true);
    var target = (targetId && targetId !== 'master' && actors[targetId]) ? actors[targetId] : nearest(a);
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
    goTo(a, 0.5, 0.02);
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
    var nx = ((e.clientX - r.left) / r.width - SIDE) / (1 - SIDE * 2);
    var ny = ((e.clientY - r.top) / r.height - FLOOR_TOP) / (FLOOR_BOT - FLOOR_TOP);
    nx = clamp(nx, 0.03, 0.97);
    ny = clamp(ny, 0, 1);
    ripple(e.clientX - r.left, e.clientY - r.top);
    var a = actors.master;
    if (!a) return;
    if (a.seated) {
      a.seated = false;
      a.el.classList.remove('seated');
      a.x = 0.5; a.y = 0.0;
    }
    a.face = nx < a.x ? -1 : 1;
    goTo(a, nx, ny);
    a.returnAt = nowMs() + 9000;
  }

  function kingGoTo(roomId) {
    var a = actors.master;
    if (!a || a.seated) return;
    var z = ZONES[roomId] || ZONES.hall;
    goTo(a, (z.x[0] + z.x[1]) / 2, Math.min(0.9, (z.y[0] + z.y[1]) / 2 + 0.15));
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
      var sp = (a.id === 'master' ? 0.30 : 0.115) * dt;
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

    /* 서로 겹치지 않게 (앉은 전하는 제외) */
    if (!a.walking && !a.seated) {
      var sepGap = sepGapNow();
      for (var oid in actors) {
        if (oid === a.id) continue;
        var o = actors[oid];
        if (o.seated) continue;
        var ddx = a.x - o.x;
        if (Math.abs(ddx) > sepGap || Math.abs(a.y - o.y) > 0.62) continue;
        if (Math.abs(ddx) < 0.003) ddx = (a.id < oid ? -1 : 1) * 0.003;
        var push = (sepGap - Math.abs(ddx)) / sepGap * 0.30 * dt;
        a.x += (ddx > 0 ? 1 : -1) * push;
      }
      a.x = clamp(a.x, 0.03, 0.97);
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

    /* 마루에 내려온 전하는 잠시 뒤 복위 */
    if (a.id === 'master' && !a.seated && !a.walking && a.returnAt && t > a.returnAt) {
      a.returnAt = 0;
      a.wantSeat = true;
      goTo(a, 0.5, 0.02);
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
          a.next = t + 4200 + Math.random() * 2600;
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
      var s = 0.80 + 0.30 * a.y;
      var base = baseHeight();
      var hh = Math.max(26, base * s);
      var ww = hh * 0.76;
      var px = W * (SIDE + a.x * (1 - SIDE * 2));
      var py = H * (FLOOR_TOP + a.y * (FLOOR_BOT - FLOOR_TOP));
      a.h = hh; a.w = ww;
      if (!a._h || Math.abs(a._h - hh) > 0.4) {
        el.style.width = ww.toFixed(1) + 'px';
        el.style.height = hh.toFixed(1) + 'px';
        a._h = hh;
      }
      el.style.transform = 'translate3d(' + (px - ww / 2).toFixed(1) + 'px,' + (py - hh).toFixed(1) + 'px,0)';
      el.style.zIndex = String(100 + Math.round(a.y * 200));
      a.body.style.transform = 'translateY(' + (-a.jumpY).toFixed(1) + 'px)';
      var k = Math.max(0.32, 1 - a.jumpY / (hh * 1.45));
      a.shadow.style.transform = 'translate(-50%,50%) scale(' + k.toFixed(3) + ')';
      a.shadow.style.opacity = (0.58 * Math.max(0.25, 1 - a.jumpY / (hh * 1.7))).toFixed(3);
    }

    if (a._face !== a.face) { a._face = a.face; el.style.setProperty('--face', a.face); }
    if (a._walk !== a.walking) { el.classList.toggle('walking', a.walking); a._walk = a.walking; }
    if (a._seated !== a.seated) { el.classList.toggle('seated', a.seated); a._seated = a.seated; }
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
    command: command,
    toThrone: toThrone
  };
})();
