/* =====================================================================
   어전 마루 · 창가 햇살 (코드 전용 · Canvas)
   - 배경 room.jpg / room-seated.jpg(1600×900)와 같은 object-fit:cover 좌표로 그린다.
   - 붉은 카펫은 마루 폴리곤 안에서 불투명 원목 널빤지로 덮여 자취를 남기지 않는다.
   - 마루 경계는 어좌 단·기둥 밑동·난간·등잔 받침을 넘지 않게 잡았다.
   - 화풍(anime 극장판 / webtoon 트렌디)마다 마루 색·윤기·빛의 세기가 다르다.
   - 이미지 생성 API 없이 Canvas 2D 만 쓴다.
   ===================================================================== */
(function () {
  'use strict';

  var ART_W = 1600, ART_H = 900;

  /* 바닥이 시작하는 경계선(그림 좌표) — 왼쪽 벽에서 오른쪽 벽까지
     어좌 단(step) 앞에서는 단의 아랫단(435~432)을 따라가 단을 덮지 않는다. */
  var FLOOR_TOP = {
    anime: [
      [0, 486], [24, 470], [44, 452], [70, 446], [96, 441], [122, 439], [150, 438], [180, 437],
      [212, 436], [240, 435], [268, 434], [300, 433], [330, 432], [360, 432], [400, 432], [440, 431],
      [472, 429], [492, 426], [512, 422], [536, 418], [556, 415], [578, 414], [600, 415], [640, 412], [680, 414], [720, 417],
      [760, 421], [800, 421], [840, 419], [880, 417], [920, 416], [960, 419], [1000, 423], [1040, 429],
      [1075, 438], [1100, 452], [1122, 464], [1150, 480], [1186, 476], [1206, 457], [1240, 455],
      [1280, 457], [1320, 458], [1360, 457], [1392, 456], [1412, 465], [1428, 502], [1470, 510],
      [1500, 507], [1522, 486], [1560, 479], [1600, 477]
    ],
    webtoon: [
      [0, 432], [20, 420], [50, 408], [80, 400], [110, 396], [150, 393], [200, 391], [250, 390],
      [300, 389], [350, 388], [400, 388], [450, 388], [500, 388], [540, 389], [580, 391], [620, 392],
      [660, 393], [700, 394], [760, 395], [820, 396], [880, 396], [940, 395],
      [1000, 392], [1040, 396], [1080, 400], [1120, 402], [1160, 400], [1200, 398], [1240, 396],
      [1280, 394], [1320, 396], [1360, 398], [1400, 400], [1440, 404], [1480, 408], [1520, 410],
      [1560, 412], [1600, 414]
    ]
  };

  /* 널빤지가 모이는 소실점 — 어전 안쪽, 카펫이 향하던 어좌 쪽 */
  var VP = { anime: { x: 812, y: 342 }, webtoon: { x: 780, y: 338 } };

  var LOOK = {
    anime: {
      pitch: 150,
      hue: [25, 30], sat: [34, 46], lum: [22, 27],
      seam: 'rgba(40,19,6,0.40)',
      grainDark: 'rgba(40,20,6,0.09)',
      grainLite: 'rgba(255,214,156,0.075)',
      topShade: 'rgba(30,13,3,0.58)',
      daisShade: 'rgba(24,10,2,0.26)',
      light: [255, 198, 116],
      lightMax: 0.18,
      wash: 0.42
    },
    webtoon: {
      pitch: 172,
      hue: [18, 23], sat: [28, 40], lum: [11, 15],
      seam: 'rgba(16,7,2,0.30)',
      grainDark: 'rgba(8,3,1,0.15)',
      grainLite: 'rgba(255,190,120,0.06)',
      topShade: 'rgba(6,2,0,0.66)',
      daisShade: 'rgba(5,2,0,0.30)',
      light: [255, 176, 92],
      lightMax: 0.24,
      wash: 0.30
    }
  };

  /* 창호문에서 마루 대각선 아래로 쏟아지는 빛줄기
     — 창호 아래쪽에서 시작해 같은 기울기(shift)로 마루에 내려앉는다 */
  var BEAMS = {
    anime: [
      { x0: 1126, x1: 1204, y0: 150, shift: -470 },
      { x0: 1234, x1: 1320, y0: 132, shift: -470 },
      { x0: 1348, x1: 1442, y0: 118, shift: -470 },
      { x0: 1470, x1: 1570, y0: 106, shift: -470 }
    ],
    webtoon: [
      { x0: 800, x1: 876, y0: 262, shift: -430 },
      { x0: 938, x1: 1020, y0: 256, shift: -430 },
      { x0: 1064, x1: 1152, y0: 250, shift: -430 },
      { x0: 1196, x1: 1290, y0: 246, shift: -430 },
      { x0: 1328, x1: 1428, y0: 242, shift: -430 },
      { x0: 1462, x1: 1600, y0: 240, shift: -430 }
    ]
  };
  /* 빛줄기 사각형(그림 좌표): 위(창호) → 아래(마루) */
  function beamQuad(b) {
    return [
      [b.x0, b.y0], [b.x1, b.y0],
      [b.x1 + b.shift, ART_H], [b.x0 + b.shift, ART_H]
    ];
  }

  /* ---------- 작은 도구 ---------- */
  function rand(i, j) {
    var x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function between(r, a, b) { return a + (b - a) * r; }

  function floorPath(ctx, theme) {
    var p = FLOOR_TOP[theme] || FLOOR_TOP.anime;
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    for (var i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
    ctx.lineTo(ART_W, ART_H);
    ctx.lineTo(0, ART_H);
    ctx.closePath();
  }
  function beamPath(ctx, b) {
    ctx.beginPath();
    ctx.moveTo(b[0][0], b[0][1]);
    ctx.lineTo(b[1][0], b[1][1]);
    ctx.lineTo(b[2][0], b[2][1]);
    ctx.lineTo(b[3][0], b[3][1]);
    ctx.closePath();
  }

  /* ---------- 마루 ---------- */
  function drawWood(ctx, theme) {
    var cfg = LOOK[theme] || LOOK.anime;
    var vp = VP[theme] || VP.anime;
    var quiet = (theme === 'webtoon');
    var topY = 330;
    var kTop = (topY - vp.y) / (ART_H - vp.y);
    var pitch = cfg.pitch;

    /* 벽·단 밑과 마루가 만나는 자리 — 부드러운 잉크선으로 이어 붙여 경계가 드러나지 않게 */
    ctx.save();
    ctx.filter = 'blur(16px)';
    ctx.strokeStyle = quiet ? 'rgba(18,9,3,0.46)' : 'rgba(58,35,16,0.34)';
    ctx.lineWidth = 16;
    ctx.lineJoin = 'round';
    var fq = FLOOR_TOP[theme] || FLOOR_TOP.anime;
    ctx.beginPath();
    ctx.moveTo(fq[0][0], fq[0][1]);
    for (var qi = 1; qi < fq.length; qi++) ctx.lineTo(fq[qi][0], fq[qi][1]);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    floorPath(ctx, theme);
    ctx.clip();

    /* 바탕 */
    var bg = ctx.createLinearGradient(0, 380, 0, ART_H);
    bg.addColorStop(0, 'hsl(' + cfg.hue[0] + ',' + cfg.sat[0] + '%,' + (cfg.lum[0] - 4) + '%)');
    bg.addColorStop(0.5, 'hsl(' + cfg.hue[1] + ',' + cfg.sat[1] + '%,' + cfg.lum[1] + '%)');
    bg.addColorStop(1, 'hsl(' + (cfg.hue[0] + 2) + ',' + (cfg.sat[0] + 3) + '%,' + (cfg.lum[0] + 2) + '%)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 300, ART_W, ART_H - 300);

    /* 널빤지 — 소실점에서 앞쪽으로 부채꼴로 뻗되, 널마다 결만 살짝 다르게 */
    var idx = 0;
    for (var xb = -1600; xb < ART_W + 1600; xb += pitch, idx++) {
      var xb2 = xb + pitch;
      var t1x = vp.x + (xb - vp.x) * kTop, t2x = vp.x + (xb2 - vp.x) * kTop;
      var h = cfg.hue[0] + (cfg.hue[1] - cfg.hue[0]) * rand(idx, 1);
      var sq = cfg.sat[0] + (cfg.sat[1] - cfg.sat[0]) * rand(idx, 2);
      var l = cfg.lum[0] + (cfg.lum[1] - cfg.lum[0]) * rand(idx, 3);
      /* 널 하나 걸러 아주 살짝 밝고 어둡게 — 널빤지가 이어 붙은 결 */
      l += ((idx % 2) ? -1.15 : 1.15);

      ctx.beginPath();
      ctx.moveTo(xb, ART_H);
      ctx.lineTo(xb2, ART_H);
      ctx.lineTo(t2x, topY);
      ctx.lineTo(t1x, topY);
      ctx.closePath();
      ctx.fillStyle = 'hsl(' + h.toFixed(1) + ',' + sq.toFixed(1) + '%,' + l.toFixed(2) + '%)';
      ctx.fill();

      /* 나무결 — 널빤지 길이 방향으로 가는 결 */
      for (var gi = 0; gi < 5; gi++) {
        var u = 0.12 + gi * 0.19 + (rand(idx, gi + 10) - 0.5) * 0.08;
        var fx0 = xb + pitch * u;
        var fx1 = vp.x + (fx0 - vp.x) * kTop;
        ctx.beginPath();
        ctx.moveTo(fx0, ART_H);
        ctx.lineTo(fx1, topY);
        ctx.strokeStyle = (rand(idx, gi + 20) > 0.45) ? cfg.grainDark : cfg.grainLite;
        ctx.lineWidth = 0.6 + rand(idx, gi + 30) * 1.4;
        ctx.stroke();
      }
      /* 마디(널 끝 이음) — 먼 쪽일수록 촘촘하게, 널마다 어긋나게 */
      var jy = ART_H;
      for (var ji = 0; ji < 7; ji++) {
        jy = vp.y + (jy - vp.y) * 0.66;
        if (jy < topY + 6) break;
        if (rand(idx, ji + 40) < 0.46) continue;
        var kl = (jy - vp.y) / (ART_H - vp.y);
        var ax = vp.x + (xb - vp.x) * kl, bx = vp.x + (xb2 - vp.x) * kl;
        var f0 = rand(idx, ji + 50) * 0.25, f1 = 1 - rand(idx, ji + 60) * 0.25;
        ctx.beginPath();
        ctx.moveTo(ax + (bx - ax) * f0, jy);
        ctx.lineTo(ax + (bx - ax) * f1, jy);
        ctx.strokeStyle = cfg.seam;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      /* 널 사이 이음선 */
      ctx.beginPath();
      ctx.moveTo(xb, ART_H);
      ctx.lineTo(t1x, topY);
      ctx.strokeStyle = cfg.seam;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    /* 먼 쪽은 그늘 — 벽 가까운 마루가 어둡고 앞으로 올수록 밝다 */
    var shade = ctx.createLinearGradient(0, 340, 0, 660);
    shade.addColorStop(0, quiet ? 'rgba(6,2,0,0.72)' : 'rgba(28,12,3,0.58)');
    shade.addColorStop(0.5, quiet ? 'rgba(6,2,0,0.26)' : 'rgba(28,12,3,0.18)');
    shade.addColorStop(1, 'rgba(20,8,2,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 300, ART_W, 400);

    var lc = cfg.light;

    /* 창가에서 들어오는 빛 — 마루 오른쪽이 환하다 */
    ctx.globalCompositeOperation = 'screen';
    var lg = ctx.createRadialGradient(1560, 430, 40, 1560, 430, 790);
    lg.addColorStop(0, 'rgba(' + lc.join(',') + ',' + cfg.lightMax.toFixed(2) + ')');
    lg.addColorStop(0.45, 'rgba(' + lc.join(',') + ',' + (cfg.lightMax * 0.38).toFixed(2) + ')');
    lg.addColorStop(1, 'rgba(' + lc.join(',') + ',0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 300, ART_W, ART_H - 300);

    /* 빛줄기가 닿은 자리 — 마루 위 햇빛 반사 패치 */
    ctx.filter = 'blur(30px)';
    var patches = BEAMS[theme] || BEAMS.anime;
    for (var pi = 0; pi < patches.length; pi++) {
      var pb = beamQuad(patches[pi]);
      ctx.beginPath();
      ctx.moveTo(pb[3][0] - 20, ART_H);
      ctx.lineTo(pb[2][0] + 20, ART_H);
      ctx.lineTo(pb[2][0] + 60, 640);
      ctx.lineTo(pb[3][0] - 60, 640);
      ctx.closePath();
      ctx.fillStyle = 'rgba(' + lc.join(',') + ',' + (0.14 + 0.04 * rand(pi, 3)).toFixed(2) + ')';
      ctx.fill();
    }
    /* 창호 반사 — 오른쪽 마루에 길게 비친 창살 */
    ctx.filter = 'blur(18px)';
    for (var wi = 0; wi < 5; wi++) {
      var wx = 1160 + wi * 92;
      ctx.beginPath();
      ctx.moveTo(wx, 400);
      ctx.lineTo(wx + 24, 400);
      ctx.lineTo(wx + 24 - 130, 900);
      ctx.lineTo(wx - 130, 900);
      ctx.closePath();
      ctx.fillStyle = 'rgba(' + lc.join(',') + ',' + (0.04 + 0.02 * wi).toFixed(3) + ')';
      ctx.fill();
    }
    /* 웹툰 — 경계 바로 위 사진 속 창살 반사가 마루 안쪽까지 끊기지 않고 이어지게,
       경계 띠에 옅은 찬빛 세로결을 얹어 톤 차이를 지운다 */
    if (quiet) {
      ctx.filter = 'blur(10px)';
      var rTop = 372, rBot = 505;
      var rgr = ctx.createLinearGradient(0, rTop, 0, rBot);
      rgr.addColorStop(0, 'rgba(168,186,208,0.20)');
      rgr.addColorStop(0.42, 'rgba(150,168,192,0.09)');
      rgr.addColorStop(1, 'rgba(150,168,192,0)');
      ctx.fillStyle = rgr;
      for (var ri = 0; ri < 8; ri++) {
        var rx = 880 + ri * 96;
        ctx.fillRect(rx, rTop, 22 + (ri % 3) * 6, rBot - rTop);
      }
    }
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';

    /* 벽 밑 그늘 — 벽과 마루가 만나는 자리를 부드럽게 눌러 준다 */
    ctx.filter = 'blur(20px)';
    ctx.strokeStyle = cfg.topShade;
    ctx.lineWidth = 30;
    ctx.lineJoin = 'round';
    var fp = FLOOR_TOP[theme] || FLOOR_TOP.anime;
    ctx.beginPath();
    ctx.moveTo(fp[0][0], fp[0][1]);
    for (var fi = 1; fi < fp.length; fi++) ctx.lineTo(fp[fi][0], fp[fi][1]);
    ctx.stroke();

    /* 어좌 단 밑 접지 그늘 — 단을 덮지 않고 아랫단 바로 아래에 얇게 */
    ctx.fillStyle = cfg.daisShade;
    ctx.filter = 'blur(22px)';
    ctx.beginPath();
    if (ctx.ellipse) ctx.ellipse(380, 446, 240, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.filter = 'none';

    /* 옻칠한 마루의 얇은 광택 */
    ctx.globalCompositeOperation = 'screen';
    var gl = ctx.createLinearGradient(0, 520, 0, ART_H);
    gl.addColorStop(0, 'rgba(255,235,196,0.045)');
    gl.addColorStop(0.55, 'rgba(255,226,178,0.012)');
    gl.addColorStop(1, 'rgba(255,214,150,0.045)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, 300, ART_W, ART_H - 300);
    ctx.globalCompositeOperation = 'source-over';

    ctx.restore();
  }

  /* ---------- 빛줄기 · 빛 입자 ---------- */
  function drawBeams(ctx, theme) {
    var cfg = LOOK[theme] || LOOK.anime;
    var lc = cfg.light;
    var beams = BEAMS[theme] || BEAMS.anime;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    /* 창호지 전체가 환하게 번지는 빛 */
    var wg = ctx.createRadialGradient(1420, 250, 40, 1420, 250, 560);
    wg.addColorStop(0, 'rgba(' + lc.join(',') + ',0.16)');
    wg.addColorStop(0.5, 'rgba(' + lc.join(',') + ',0.045)');
    wg.addColorStop(1, 'rgba(' + lc.join(',') + ',0)');
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, ART_W, ART_H);

    for (var i = 0; i < beams.length; i++) {
      var q = beamQuad(beams[i]);

      /* 빛기둥 몸통 — 창호에서 마루로 내려앉는 대각선 */
      var g = ctx.createLinearGradient(q[0][0], q[0][1], q[2][0], q[2][1]);
      g.addColorStop(0, 'rgba(' + lc.join(',') + ',0.02)');
      g.addColorStop(0.22, 'rgba(' + lc.join(',') + ',' + (0.17 + i * 0.010).toFixed(3) + ')');
      g.addColorStop(0.62, 'rgba(' + lc.join(',') + ',' + (0.28 + i * 0.012).toFixed(3) + ')');
      g.addColorStop(0.88, 'rgba(' + lc.join(',') + ',0.08)');
      g.addColorStop(1, 'rgba(' + lc.join(',') + ',0.01)');
      ctx.filter = 'blur(9px)';
      ctx.fillStyle = g;
      beamPath(ctx, q);
      ctx.fill();

      /* 가운데 밝은 심 */
      var cx0 = q[0][0] * 0.66 + q[1][0] * 0.34, cx1 = q[0][0] * 0.34 + q[1][0] * 0.66;
      var bx0 = q[3][0] * 0.66 + q[2][0] * 0.34, bx1 = q[3][0] * 0.34 + q[2][0] * 0.66;
      var g2 = ctx.createLinearGradient(0, q[0][1], 0, ART_H);
      g2.addColorStop(0, 'rgba(' + lc.join(',') + ',0.015)');
      g2.addColorStop(0.5, 'rgba(' + lc.join(',') + ',0.22)');
      g2.addColorStop(0.85, 'rgba(' + lc.join(',') + ',0.05)');
      g2.addColorStop(1, 'rgba(' + lc.join(',') + ',0)');
      ctx.filter = 'blur(4.5px)';
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.moveTo(cx0, q[0][1]);
      ctx.lineTo(cx1, q[0][1]);
      ctx.lineTo(bx1, ART_H);
      ctx.lineTo(bx0, ART_H);
      ctx.closePath();
      ctx.fill();

      /* 마루에 닿는 빛 웅덩이 */
      var mx = (q[3][0] + q[2][0]) / 2;
      ctx.filter = 'blur(34px)';
      var mg = ctx.createRadialGradient(mx, ART_H - 60, 8, mx, ART_H - 60, 230);
      mg.addColorStop(0, 'rgba(' + lc.join(',') + ',0.26)');
      mg.addColorStop(1, 'rgba(' + lc.join(',') + ',0)');
      ctx.fillStyle = mg;
      ctx.fillRect(mx - 280, ART_H - 330, 560, 330);
    }
    ctx.filter = 'none';
    ctx.restore();
  }

  /* ---------- 좌표 맞춤 (object-fit:cover + object-position) ---------- */
  var DPR = 1;
  function focusFrac() {
    var img = document.querySelector('.hall-img');
    if (!img) return 0.5;
    var v = img.style.objectPosition || '';
    var m = /([\d.]+)%/.exec(v);
    if (m) return Math.max(0, Math.min(1, parseFloat(m[1]) / 100));
    return 0.5;
  }
  function setup(cv) {
    if (!cv) return null;
    var w = cv.clientWidth || cv.parentNode.clientWidth || 0;
    var h = cv.clientHeight || cv.parentNode.clientHeight || 0;
    if (!w || !h) return null;
    DPR = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    var pw = Math.round(w * DPR), ph = Math.round(h * DPR);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    var ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var s = Math.max(w / ART_W, h / ART_H);
    var ox = (w - ART_W * s) * focusFrac();
    var oy = (h - ART_H * s) * 0.5;
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    return ctx;
  }

  function themeName() {
    var t = document.documentElement.getAttribute('data-theme');
    return (t === 'webtoon') ? 'webtoon' : 'anime';
  }

  var floorCv, beamCv, dust;
  var pending = false;

  function render() {
    pending = false;
    var theme = themeName();
    var c1 = setup(floorCv);
    if (c1) drawWood(c1, theme);
    var c2 = setup(beamCv);
    if (c2) drawBeams(c2, theme);
  }
  function schedule() {
    if (pending) return;
    pending = true;
    if (window.requestAnimationFrame) requestAnimationFrame(render);
    else setTimeout(render, 60);
  }

  function makeDust() {
    if (!dust || dust.getAttribute('data-built') === '1') return;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 22; i++) {
      var sp = document.createElement('i');
      var size = (1.6 + Math.random() * 2.6).toFixed(1);
      sp.style.left = (38 + Math.random() * 60).toFixed(1) + '%';
      sp.style.top = (8 + Math.random() * 70).toFixed(1) + '%';
      sp.style.width = size + 'px';
      sp.style.height = size + 'px';
      sp.style.animationDuration = (9 + Math.random() * 9).toFixed(1) + 's';
      sp.style.animationDelay = (-Math.random() * 12).toFixed(1) + 's';
      sp.style.opacity = '0';
      frag.appendChild(sp);
    }
    dust.appendChild(frag);
    dust.setAttribute('data-built', '1');
  }

  function boot() {
    var palace = document.getElementById('palace');
    if (!palace) return;
    floorCv = document.getElementById('floorWood');
    beamCv = document.getElementById('sunBeams');
    dust = document.getElementById('sunDust');
    if (dust) makeDust();

    schedule();
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule, { passive: true });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) schedule(); });

    /* 화풍 전환 · object-position 변화 · 어좌 배경 전환을 따라간다 */
    try {
      new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    } catch (e) { /* 무시 */ }
    var img = document.querySelector('.hall-img');
    if (img) {
      try {
        new MutationObserver(schedule).observe(img, { attributes: true, attributeFilter: ['style', 'src'] });
      } catch (e) { /* 무시 */ }
      if (!img.complete) img.addEventListener('load', schedule, { once: true });
    }
    var art = palace.querySelector('.hall-art');
    if (art) {
      try {
        new MutationObserver(schedule).observe(art, { attributes: true, attributeFilter: ['class'] });
      } catch (e) { /* 무시 */ }
    }
    if (window.ResizeObserver) {
      try { new ResizeObserver(schedule).observe(palace); } catch (e) { /* 무시 */ }
    }
    /* 안전망 — 앱이 object-position 을 다시 잡는 순간을 놓치지 않게 */
    var sig = '';
    setInterval(function () {
      var img2 = document.querySelector('.hall-img');
      var s2 = (img2 ? img2.style.objectPosition : '') + '|' + themeName() + '|' +
        palace.clientWidth + 'x' + palace.clientHeight;
      if (s2 !== sig) { sig = s2; schedule(); }
    }, 700);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
