/* =====================================================================
   어전 마루 · 창가 햇살 (코드 전용 · Canvas)
   - 배경 room.jpg / room-seated.jpg(1600×900)와 같은 object-fit:cover 좌표로 그린다.
   - 마루 색은 배경 그림의 실제 마루 픽셀을 실측해 만든 색 지도(TONE[*].map)를 따른다.
     · anime   : 어좌 단·붉은 기둥 아래의 자단(紫檀)·체리 옻칠처럼 붉은기가 도는 짙은 적갈 원목
                 (hsl 11~12, 채도 64~65%, 명도 20~27%) — 위쪽 붉은 옻칠 마루가 앞까지 그대로 이어진다
                 오른쪽 창가 햇살만 국소적으로 밝고, 바탕 자체는 밝게 들뜨지 않는다
     · webtoon : 뒤쪽 검붉은 궁궐과 이어지는 짙은 적갈·흑갈색 대청마루 (명도 9~15%)
   - 경계(FLOOR_TOP) 바로 아래에는 배경 그림 픽셀을 위아래로 되비춘 띠(seamBand)를 얹어
     옻칠 마루의 반사처럼 이어 붙인다 → 앞마루와 뒤 배경이 한 몸처럼 이어진다.
   - 붉은 카펫은 마루 폴리곤 안에서 불투명 원목 널빤지로 덮여 자취를 남기지 않는다.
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
      [0, 438], [20, 430], [50, 422], [80, 416], [110, 412], [150, 409], [200, 407], [250, 405],
      [300, 404], [350, 403], [400, 402], [450, 401], [500, 400], [540, 399], [580, 398], [620, 397],
      [660, 396], [700, 395], [760, 395], [820, 396], [880, 396], [940, 395],
      [1000, 392], [1040, 396], [1080, 400], [1120, 402], [1160, 400], [1200, 398], [1240, 396],
      [1280, 394], [1320, 396], [1360, 398], [1400, 400], [1440, 404], [1480, 408], [1520, 410],
      [1560, 412], [1600, 414]
    ]
  };

  /* 널빤지가 모이는 소실점 — 어전 안쪽, 카펫이 향하던 어좌 쪽 */
  var VP = { anime: { x: 812, y: 342 }, webtoon: { x: 780, y: 338 } };

  /* ---------- 마루 색 지도 (배경 그림 실측) ----------
     map: [x, r, g, b] — room-seated.jpg 에서 경계 바로 위(마루) 픽셀을 100px 폭으로 중앙값 샘플.
          좁은 반사광(창호 반사)은 지도에서 빼고 reflect 로 따로 얹는다. */
  var TONE = {
    anime: {
      pitch: 150,
      /* 붉은기 도는 적갈·자단 옻칠 원목 — 왼쪽은 어둡고 오른쪽 창가로 갈수록 조금씩 밝은 붉은 갈색.
         노란기 도는 갈색(H 20~23)을 걷어내고 위쪽 붉은 기둥·단청 반사와 같은 계열로 맞춘다.
         (hsl H 11~12 · S 64~65% · L 20~27%, R 채널이 뚜렷하게 살아 있는 깊은 붉은 갈색) */
      map: [
        [0, 86, 31, 19], [120, 88, 32, 19], [260, 91, 33, 20], [420, 93, 34, 20],
        [560, 96, 35, 21], [700, 99, 36, 21], [840, 101, 37, 22], [980, 104, 38, 22],
        [1120, 106, 39, 23], [1260, 109, 40, 23], [1400, 111, 41, 24], [1600, 113, 42, 25]
      ],
      plankVar: 0.11,
      plankRed: 0.045,
      seam: 'rgba(60,24,10,0.44)',
      grainDark: 'rgba(62,26,10,0.18)',
      grainLite: 'rgba(255,176,120,0.075)',
      light: [255, 160, 102],
      lightMax: 0.105,
      lift: 0.026,
      liftC: [255, 148, 92],
      gloss: 0.017,
      beamK: 1.0,
      bandH: 58,
      reflect: [
        { x: 700, w: 168, top: 412, len: 210, skew: 26, a: 0.055, c: [255, 178, 116], blur: 30 },
        { x: 812, w: 120, top: 412, len: 190, skew: 22, a: 0.048, c: [255, 182, 120], blur: 26 },
        { x: 1152, w: 118, top: 470, len: 320, skew: -34, a: 0.055, c: [255, 178, 116], blur: 26 },
        { x: 1290, w: 92, top: 452, len: 280, skew: -28, a: 0.046, c: [255, 174, 112], blur: 24 },
        { x: 1412, w: 140, top: 462, len: 340, skew: -36, a: 0.060, c: [255, 182, 122], blur: 28 },
        { x: 1528, w: 116, top: 480, len: 320, skew: -26, a: 0.056, c: [255, 180, 118], blur: 26 },
        { x: 1005, w: 66, top: 425, len: 250, skew: -12, a: 0.052, c: [176, 48, 20], blur: 26 }
      ]
    },
    webtoon: {
      pitch: 172,
      /* 뒤쪽 검붉은 장막·기둥과 위화감 없는 묵직한 짙은 적갈·흑갈색 (hsl H 17~20 · S 58~63%) */
      map: [
        [0, 38, 18, 10], [200, 41, 20, 11], [400, 44, 21, 11], [600, 47, 23, 12],
        [800, 50, 24, 12], [1000, 53, 26, 13], [1200, 56, 27, 13], [1400, 59, 29, 14], [1600, 62, 30, 14]
      ],
      plankVar: 0.15,
      seam: 'rgba(10,5,2,0.48)',
      grainDark: 'rgba(8,3,1,0.24)',
      grainLite: 'rgba(255,190,124,0.055)',
      light: [255, 176, 100],
      lightMax: 0.15,
      lift: 0.048,
      liftC: [255, 172, 100],
      gloss: 0.055,
      beamK: 0.40,
      bandH: 54,
      reflect: [
        { x: 34, w: 40, top: 430, len: 190, skew: 6, a: 0.20, c: [255, 168, 82], blur: 18 },
        { x: 272, w: 34, top: 415, len: 170, skew: 4, a: 0.16, c: [255, 166, 84], blur: 16 },
        { x: 606, w: 44, top: 404, len: 200, skew: -4, a: 0.17, c: [255, 172, 88], blur: 18 },
        { x: 780, w: 38, top: 400, len: 190, skew: -6, a: 0.15, c: [255, 170, 86], blur: 16 },
        { x: 1116, w: 46, top: 405, len: 210, skew: -8, a: 0.17, c: [255, 176, 92], blur: 20 },
        { x: 1416, w: 52, top: 410, len: 230, skew: -10, a: 0.18, c: [255, 178, 94], blur: 20 },
        { x: 960, w: 130, top: 400, len: 320, skew: -20, a: 0.032, c: [255, 190, 130], blur: 26 },
        { x: 1240, w: 160, top: 400, len: 340, skew: -24, a: 0.034, c: [255, 190, 130], blur: 28 },
        { x: 1520, w: 150, top: 412, len: 330, skew: -22, a: 0.032, c: [255, 188, 128], blur: 26 }
      ]
    }
  };

  /* 창호문에서 마루 대각선 아래로 쏟아지는 빛줄기
     — 창호 아래쪽에서 시작해 같은 기울기(shift)로 마루에 내려앉는다 */
  var BEAMS = {
    /* shift = dirX × (ART_H - y0) — 모든 빛줄기가 서로 나란하고,
       바닥 창살 무늬(SUN.dirX)와도 같은 기울기로 한 직선에 놓인다 */
    anime: [
      { x0: 1126, x1: 1204, y0: 150, shift: -637 },
      { x0: 1234, x1: 1320, y0: 132, shift: -653 },
      { x0: 1348, x1: 1442, y0: 118, shift: -665 },
      { x0: 1470, x1: 1570, y0: 106, shift: -675 }
    ],
    webtoon: [
      { x0: 800, x1: 876, y0: 262, shift: -542 },
      { x0: 938, x1: 1020, y0: 256, shift: -547 },
      { x0: 1064, x1: 1152, y0: 250, shift: -553 },
      { x0: 1196, x1: 1290, y0: 246, shift: -556 },
      { x0: 1328, x1: 1428, y0: 242, shift: -559 },
      { x0: 1462, x1: 1600, y0: 240, shift: -561 }
    ]
  };
  /* 빛줄기 사각형(그림 좌표): 위(창호) → 아래(마루) */
  function beamQuad(b) {
    return [
      [b.x0, b.y0], [b.x1, b.y0],
      [b.x1 + b.shift, ART_H], [b.x0 + b.shift, ART_H]
    ];
  }
  function beamPath(ctx, b) {
    ctx.beginPath();
    ctx.moveTo(b[0][0], b[0][1]);
    ctx.lineTo(b[1][0], b[1][1]);
    ctx.lineTo(b[2][0], b[2][1]);
    ctx.lineTo(b[3][0], b[3][1]);
    ctx.closePath();
  }

  /* ---------- 창살 빛·그림자 (원근 투영) ----------
     오른쪽 벽의 실제 구조를 그대로 따라 마루 위로 이어 내린다.
       · 창틀·창살이 있는 칸   → 격자 빛칸 + 살 그림자 (뒤에선 작고 촘촘, 앞으로 올수록 크게 벌어짐)
       · 창틀 없이 트인 개구부 → 격자 없이 통째로 내리쬐는 햇빛
       · 기둥                  → 마루를 가르는 어두운 그림자 띠
     좌표는 그림 좌표(1600×900). 창호의 네 귀퉁이를 호모그래피로 마루에 투영해
     살 간격이 창가에서 촘촘하고 카메라 쪽으로 갈수록 1.16배씩 벌어지게 그린다.
     (빛은 반투명 캔버스에 모아 한 번에 screen 합성 → 칸끼리 겹쳐도 자연스럽게 더해진다) */
  var SUN = {
    anime: {
      dirX: -0.85,          /* 아래로 1 내려갈 때 왼쪽으로 0.85 — 공중 햇살(BEAMS)과 같은 각.
                               빛줄기가 마루에 내려앉은 자리에서 창살 무늬가 같은 방향으로
                               이어져 한 직선처럼 읽힌다 */
      len: 400,             /* 벽에서 앞마루까지 그림자가 흐르는 길이(그림 y) */
      farW: 1.90,           /* 카메라 쪽 끝에서 띠가 벌어지는 배율 */
      tilt: -0.15,          /* 창살 가로선이 화면에서 기우는 정도 — 벽 바닥선과 거의 나란히 */
      light: [255, 200, 134],
      cellA: 0.46,          /* 햇빛 칸 하나의 밝기 */
      bayA: 0.34,           /* 트인 개구부의 통햇빛 */
      soft: 1.10,           /* 칸 경계 번짐(그림 px) — 창가 쪽은 거의 또렷하게 */
      glow: 7.0,            /* 같은 무늬를 크게 번진 빛으로 한 겹 더 — 빛다운 번짐만 남긴다 */
      glowA: 0.26,
      /* 창가(위) → 앞마루(아래) 거리별 세 겹 번짐 — 가까울수록 또렷, 멀수록 부드럽게 */
      blur: [1.20, 3.60, 7.80],
      lightA: [1.00, 0.90, 0.68],
      shadowA: [1.00, 0.86, 0.58],
      mull: 'rgba(26,7,1,',
      mullA: 0.55,
      pillar: 'rgba(14,4,1,',
      pillarA: 0.34,
      insetU: 0.09,         /* 빛칸이 살에서 물러나는 폭(칸 폭 대비) */
      insetV: 0.13,
      mullU: 0.17,          /* 세로 살 폭(칸 폭 대비) */
      mullV: 0.26,          /* 가로 살 폭(그 줄 높이 대비) */
      parts: [
        /* 창틀·창살 있는 창호 (뒤쪽 작은 창들 → 오른쪽 큰 창) */
        { k: 'lat', a: 588, b: 642, cols: 3, rows: 6, s: 0.42, len: 300 },
        { k: 'lat', a: 662, b: 718, cols: 3, rows: 6, s: 0.55, len: 330 },
        { k: 'lat', a: 748, b: 814, cols: 4, rows: 7, s: 0.66, len: 350 },
        { k: 'lat', a: 874, b: 912, cols: 2, rows: 7, s: 0.46, len: 330 },
        /* 창틀 없이 활짝 트인 대청 개구부 — 격자 없는 통햇빛 */
        { k: 'bay', a: 934, b: 1090, s: 1.0, len: 380 },
        /* 오른쪽 큰 창살 창호 + 그 뒤쪽 창 */
        { k: 'lat', a: 1166, b: 1322, cols: 5, rows: 8, s: 1.0, len: 420 },
        { k: 'lat', a: 1386, b: 1424, cols: 2, rows: 7, s: 0.60, len: 360 },
        { k: 'lat', a: 1518, b: 1600, cols: 3, rows: 8, s: 0.86, len: 420 },
        /* 기둥 — 어두운 그림자 띠 (앞쪽 큰 기둥은 발치가 더 아래) */
        { k: 'pil', a: 714, b: 760, s: 0.45 },
        { k: 'pil', a: 820, b: 876, s: 0.60 },
        { k: 'pil', a: 904, b: 944, s: 0.45 },
        { k: 'pil', a: 1090, b: 1168, s: 0.85 },
        { k: 'pil', a: 1320, b: 1376, s: 0.65 },
        { k: 'pil', a: 1406, b: 1512, s: 0.80, y: 700, len: 230 }
      ]
    },
    webtoon: {
      dirX: -0.85,          /* 창호의 달빛도 공중 빛줄기와 같은 각으로 내려앉는다 */
      len: 360,
      farW: 1.80,
      tilt: -0.18,
      light: [190, 208, 244],   /* 등잔·달빛이 창살을 통과한 옅은 푸른 빛 */
      cellA: 0.13,              /* 깨끗한 검붉은 마루 위에 은은한 창살 결만 */
      bayA: 0.05,
      soft: 0.85,
      glow: 5.0,
      glowA: 0.06,
      /* 달빛 창살은 창가 가까이에서 또렷하고, 앞으로 오면 옅게 사라진다
         (넓게 번져 뿌옇게 엉기지 않게 번짐 폭을 좁게 둔다) */
      blur: [1.10, 2.40, 4.80],
      lightA: [1.00, 0.88, 0.62],
      shadowA: [1.00, 0.84, 0.58],
      mull: 'rgba(4,2,1,',
      mullA: 0.56,
      pillar: 'rgba(3,1,1,',
      pillarA: 0.42,
      insetU: 0.09,
      insetV: 0.13,
      mullU: 0.18,
      mullV: 0.26,
      parts: [
        { k: 'lat', a: 892, b: 978, cols: 4, rows: 7, s: 0.85 },
        { k: 'lat', a: 1000, b: 1058, cols: 3, rows: 7, s: 0.80 },
        { k: 'lat', a: 1080, b: 1124, cols: 2, rows: 6, s: 0.75 },
        { k: 'lat', a: 1158, b: 1204, cols: 3, rows: 6, s: 0.90 },
        { k: 'lat', a: 1228, b: 1300, cols: 4, rows: 7, s: 1.0 },
        { k: 'lat', a: 1310, b: 1358, cols: 2, rows: 6, s: 0.80 },
        { k: 'lat', a: 1388, b: 1422, cols: 2, rows: 6, s: 0.70 },
        { k: 'lat', a: 1438, b: 1500, cols: 3, rows: 7, s: 0.95 },
        { k: 'lat', a: 1518, b: 1582, cols: 3, rows: 7, s: 0.90 },
        { k: 'pil', a: 978, b: 1000, s: 0.6 },
        { k: 'pil', a: 1058, b: 1080, s: 0.6 },
        { k: 'pil', a: 1124, b: 1158, s: 0.65 },
        { k: 'pil', a: 1204, b: 1228, s: 0.6 },
        { k: 'pil', a: 1300, b: 1310, s: 0.45 },
        { k: 'pil', a: 1358, b: 1388, s: 0.6 },
        { k: 'pil', a: 1422, b: 1438, s: 0.5 },
        { k: 'pil', a: 1500, b: 1518, s: 0.6 },
        { k: 'pil', a: 1582, b: 1600, s: 0.55 }
      ]
    }
  };

  /* ---------- 작은 도구 ---------- */
  function rand(i, j) {
    var x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* 색 지도에서 x 위치의 마루 색을 선형 보간해 꺼낸다 */
  function toneAt(theme, x) {
    var m = (TONE[theme] || TONE.anime).map;
    if (x <= m[0][0]) return [m[0][1], m[0][2], m[0][3]];
    for (var i = 1; i < m.length; i++) {
      if (x <= m[i][0]) {
        var a = m[i - 1], b = m[i];
        var t = (x - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
      }
    }
    var l = m[m.length - 1];
    return [l[1], l[2], l[3]];
  }
  function tint(c, k, kr) {
    var r = clamp(Math.round(c[0] * k * (kr || 1)), 0, 255);
    var g = clamp(Math.round(c[1] * k), 0, 255);
    var b = clamp(Math.round(c[2] * k), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function rgba(c, a) {
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function boundaryAt(theme, x) {
    var p = FLOOR_TOP[theme] || FLOOR_TOP.anime;
    if (x <= p[0][0]) return p[0][1];
    for (var i = 1; i < p.length; i++) {
      if (x <= p[i][0]) {
        var a = p[i - 1], b = p[i];
        return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      }
    }
    return p[p.length - 1][1];
  }

  function floorPath(ctx, theme) {
    var p = FLOOR_TOP[theme] || FLOOR_TOP.anime;
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    for (var i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
    ctx.lineTo(ART_W, ART_H);
    ctx.lineTo(0, ART_H);
    ctx.closePath();
  }
  /* ---------- 경계 잇기: 배경 그림을 옻칠 마루에 되비춘다 ---------- */
  var imgCache = {}, bandCache = {};

  function seatedNow() {
    var art = document.querySelector('.hall-art');
    return !!(art && art.classList.contains('seat-on'));
  }
  function themeName() {
    var t = document.documentElement.getAttribute('data-theme');
    return (t === 'webtoon') ? 'webtoon' : 'anime';
  }
  function bgSrc(theme) {
    return 'assets/themes/' + theme + '/' + (seatedNow() ? 'room-seated.jpg' : 'room.jpg');
  }
  function loadedImage(src) {
    var rec = imgCache[src];
    if (!rec) {
      var im = new Image();
      rec = imgCache[src] = { img: im, ready: false };
      im.onload = function () { rec.ready = true; schedule(); };
      im.onerror = function () { /* 배경을 못 읽으면 띠 없이 그린다 */ };
      im.decoding = 'async';
      im.src = src;
    }
    return rec.ready ? rec.img : null;
  }

  /* 경계 바로 위 H 픽셀을 위아래로 뒤집어, 경계에서 1 → 아래로 0 으로 사그라지는 띠 */
  function buildBand(img, theme) {
    var cfg = TONE[theme] || TONE.anime;
    var H = Math.max(24, Math.min(120, Math.round(cfg.bandH || 58)));
    var cv = document.createElement('canvas');
    cv.width = ART_W; cv.height = H;
    var t = cv.getContext('2d');
    if (!t) return null;
    var step = 8;
    for (var x = 0; x < ART_W; x += step) {
      var b = boundaryAt(theme, x + step * 0.5);
      /* 경계 '바로 위' 픽셀부터 되비춘다 — 경계선 바로 아래 행에는 마루와 벽이 만나는
         밝은 띠(마감선)가 섞여 있어, 그 행을 되비추면 경계선이 밝은 가로줄로 보인다.
         2px 위에서부터 되비추면 경계 위 그림과 색이 그대로 이어져 선이 생기지 않는다. */
      var sy = clamp(Math.round(b) - H - 2, 0, Math.max(0, (img.naturalHeight || ART_H) - H));
      t.save();
      t.translate(x, 0);
      t.scale(1, -1);
      t.drawImage(img, x, sy, step, H, 0, -H, step, H);
      t.restore();
    }
    /* 되비치는 대상이 그림 속 '앞마당'의 옛 마루(노란기 갈색)이므로, 띠의 색상(hue)만 그 화풍의
       옻칠 마루 색(TONE[*].map) 계열로 맞춘다. 명도·채도는 되비침 그대로 두어
       경계 아래에서 갈색으로 꺾이지 않고 앞마루로 이어지게 한다.
       (hue 혼합은 불투명으로 칠해지므로 반드시 색 보정을 먼저 하고, 사라지는 띠는 그 뒤에 준다) */
    /* 되비친 띠의 세로 방향만 살짝 풀어 준다 — 배경 그림의 마루 마감선(밝은 1~2px 띠)이
       경계선 바로 아래에 그대로 되비치면 얇은 '가로줄'로 보이기 때문 */
    blurBandY(t, ART_W, H, 2);

    var tb = toneAt(theme, 800);
    t.globalCompositeOperation = 'hue';
    t.fillStyle = 'rgb(' + Math.round(tb[0]) + ',' + Math.round(tb[1]) + ',' + Math.round(tb[2]) + ')';
    t.fillRect(0, 0, ART_W, H);

    var g = t.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.26, 'rgba(0,0,0,0.66)');
    g.addColorStop(0.58, 'rgba(0,0,0,0.26)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    t.globalCompositeOperation = 'destination-in';
    t.fillStyle = g;
    t.fillRect(0, 0, ART_W, H);
    t.globalCompositeOperation = 'source-over';
    return cv;
  }

  /* 띠 캔버스의 세로 방향(±R)만 박스 블러 — 대각 반사는 그대로 두고 얇은 가로 띠만 풀린다 */
  function blurBandY(c, W, H, R) {
    var img;
    try { img = c.getImageData(0, 0, W, H); } catch (e) { return; }
    var d = img.data, out = new Uint8ClampedArray(d.length), k, yy, i;
    for (var x = 0; x < W; x++) {
      var col = x * 4;
      for (var y = 0; y < H; y++) {
        var r = 0, g = 0, b = 0, a = 0, n = 0;
        for (k = -R; k <= R; k++) {
          yy = y + k; if (yy < 0) yy = 0; else if (yy >= H) yy = H - 1;
          i = (yy * W + x) * 4;
          r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; n++;
        }
        var j = (y * W + x) * 4;
        out[j] = r / n; out[j + 1] = g / n; out[j + 2] = b / n; out[j + 3] = a / n;
      }
    }
    img.data.set(out);
    c.putImageData(img, 0, 0);
  }

  function drawSeamBand(ctx, theme) {
    var img = loadedImage(bgSrc(theme));
    if (!img) return false;
    var key = theme + '|' + (img.currentSrc || img.src || '');
    var band = bandCache[key];
    if (!band) {
      band = buildBand(img, theme);
      if (!band) return false;
      bandCache[key] = band;
    }
    var H = band.height, step = 8;
    /* 마루 클립의 아랩트(안티에일리어싱) 경계가 그림과 마주쳐 남는 1px 가로줄을 덮도록,
       마루 영역을 경계선보다 3px 위까지 넓혀 그린다. */
    var p = FLOOR_TOP[theme] || FLOOR_TOP.anime;
    var LIFT = 3;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1] - LIFT);
    for (var k = 1; k < p.length; k++) ctx.lineTo(p[k][0], p[k][1] - LIFT);
    ctx.lineTo(ART_W, ART_H);
    ctx.lineTo(0, ART_H);
    ctx.closePath();
    ctx.clip();
    for (var x = 0; x < ART_W; x += step) {
      var b = boundaryAt(theme, x + step * 0.5);
      ctx.drawImage(band, x, 0, step, H, x, Math.round(b) - LIFT, step, H);
    }
    ctx.restore();
    return true;
  }

  /* 창가(0) → 앞마루(1) 사이를 1.16배씩 벌어지는 등비로 나눈 위치 */
  function sunRow(i, n) {
    var r = 1.16;
    return (Math.pow(r, i) - 1) / (Math.pow(r, n) - 1);
  }

  /* 네 귀퉁이 P0(0,0)·P1(1,0)·P2(1,1)·P3(0,1) → 마루 위 사각형으로 가는 투영.
     살 간격이 원근에 따라 벌어지고, 살선은 그대로 곧게 남는다. */
  function homography(P0, P1, P2, P3) {
    var dx1 = P1[0] - P2[0], dx2 = P3[0] - P2[0], dx3 = P0[0] - P1[0] + P2[0] - P3[0];
    var dy1 = P1[1] - P2[1], dy2 = P3[1] - P2[1], dy3 = P0[1] - P1[1] + P2[1] - P3[1];
    var g = 0, h = 0;
    var den = dx1 * dy2 - dx2 * dy1;
    if ((dx3 !== 0 || dy3 !== 0) && Math.abs(den) > 1e-9) {
      g = (dx3 * dy2 - dx2 * dy3) / den;
      h = (dx1 * dy3 - dx3 * dy1) / den;
    }
    var a = P1[0] - P0[0] + g * P1[0];
    var b = P3[0] - P0[0] + h * P3[0];
    var c = P0[0];
    var d = P1[1] - P0[1] + g * P1[1];
    var e = P3[1] - P0[1] + h * P3[1];
    var f = P0[1];
    return function (u, v) {
      var w = g * u + h * v + 1;
      if (!w) w = 1e-6;
      return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
    };
  }

  /* 창호(또는 기둥)의 벽 위 자리 → 마루 위 투영 */
  function sunMap(theme, p, cfg) {
    var w = p.b - p.a;
    var len = p.len || cfg.len;
    var farW = p.farW || cfg.farW;
    var tilt = (p.tilt != null ? p.tilt : cfg.tilt);
    var yL = (p.y != null) ? p.y : boundaryAt(theme, (p.a + p.b) * 0.5) + 3;
    var yR = yL + tilt * w;            /* 벽 바닥선이 화면에서 기우는 만큼 */
    var ex = (farW - 1) * w * 0.5;
    var P0 = [p.a, yL];
    var P1 = [p.b, yR];
    var P3 = [P0[0] + cfg.dirX * len - ex, P0[1] + len - tilt * ex];
    var P2 = [P1[0] + cfg.dirX * len + ex, P1[1] + len + tilt * ex];
    return homography(P0, P1, P2, P3);
  }

  function polyPath(c, q) {
    c.beginPath();
    c.moveTo(q[0][0], q[0][1]);
    for (var k = 1; k < q.length; k++) c.lineTo(q[k][0], q[k][1]);
    c.closePath();
  }

  /* 빛·그림자를 모아 그리는 반투명 캔버스 (그림 좌표 그대로 1배 — 살선을 또렷하게) */
  var LAT_S = 1;
  var latBufs = null;
  function latBuffers() {
    if (latBufs) return latBufs;
    function mk() {
      var c = document.createElement('canvas');
      c.width = Math.round(ART_W * LAT_S);
      c.height = Math.round(ART_H * LAT_S);
      var x = c.getContext('2d');
      if (x) {
        x.setTransform(LAT_S, 0, 0, LAT_S, 0, 0);
        x.clearRect(0, 0, ART_W, ART_H);
      }
      return { cv: c, ctx: x };
    }
    /* light: 창살 빛칸(또렷) · soft: 트인 개구부 통햇빛(번짐) · shadow: 살·기둥 그림자 */
    latBufs = { light: mk(), soft: mk(), shadow: mk() };
    return latBufs;
  }

  /* ---------- 거리 가중치 마스크 ----------
     실제 햇빛 그림자는 창가(위)에서는 또렷하지만, 창에서 멀어져 앞마루로 올수록
     빛이 회절·산란하며 테두리가 풀리고 옅어진다. 같은 창살 무늬를
     '또렷 / 중간 / 넓게 번짐' 세 겹으로 나눠 칠하고, 경계선에서의 거리에 따라
     세 겹의 세기를 갈아 끼우기 위한 마스크를 만든다. 마스크에는 다음이 함께 담긴다.
       · 실루엣 번짐 — 창호 투영이 비스듬히 잘린 바깥 테두리(사선·아래 끝)를 풀어
         사선 블록/데칼처럼 딱 잘려 보이지 않게 (먼 쪽일수록 더 넓게 번짐)
       · 상단 연결 — FLOOR_TOP 경계선 바로 밑, 즉 창문·기둥 발치에서도 세기가 가득 차
         창가 아래가 텅 비어 보이지 않고 위쪽 그림의 마루 빛과 바로 이어진다
       · 빛 진행 거리 — 세로 y 가 아니라 빛이 흘러온 대각선 거리에 따라 옅어진다
       · 앞마루 끝 페이드 아웃 — 마루 앞끝의 수평 직선도 눈에 띄지 않게 */
  var MASK_S = 0.5;                  /* 마스크는 절반 해상도(부드러운 값이라 충분) */
  var maskCache = {}, maskOrder = [];

  /* 경계선에서 빛이 흘러온 대각선 거리 t(0=창문 발치, 1=창살이 끝나는 먼 끝)에 따른 세기.
     창문 발치 바로 아래부터 빛이 가득 앉고(0.78), 조금 앞에서 가장 밝아진 뒤
     앞마루로 갈수록 옅어져 0 이 된다 — 창가에서 세로로 비어 보이는 구간이 없다. */
  var SUN_ENV = [
    [0.00, 0.78], [0.05, 0.94], [0.15, 1.00], [0.36, 0.97],
    [0.62, 0.80], [0.82, 0.46], [1.00, 0.00]
  ];
  function envAt(t) {
    if (t <= 0) return SUN_ENV[0][1];
    if (t >= 1) return SUN_ENV[SUN_ENV.length - 1][1];
    for (var i = 1; i < SUN_ENV.length; i++) {
      var a = SUN_ENV[i - 1], b = SUN_ENV[i];
      if (t <= b[0]) {
        var u = (t - a[0]) / (b[0] - a[0] || 1e-6);
        u = u * u * (3 - 2 * u);
        return a[1] + (b[1] - a[1]) * u;
      }
    }
    return 1;
  }
  function smooth01(a, b, x) {
    var t = clamp((x - a) / (b - a || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /* ---------- 빛 진행 거리장 ----------
     마루의 한 점에 앉은 빛이 어디서 출발했는지(경계선 위 창문·기둥 발치)를
     빛의 진행 방향으로 거슬러 올라가 찾고, 그 대각선 거리를 잰다.
       · 세로 y 거리가 아니라 '창문 발치에서 빛이 흘러온 거리'이므로
         창문 바로 아래는 0(가득) — 창가 아래가 비어 보이지 않는다
       · 창에서 멀어질수록 커지므로 거리에 따라 자연스럽게 옅어진다
     거리장은 화풍·길이마다 한 번만 계산해 세 겹(near/mid/far) 마스크가 함께 쓴다. */
  var distCache = {}, distOrder = [];
  function sunDist(theme, span) {
    var key = theme + '|' + Math.round(span);
    if (distCache[key]) return distCache[key];
    var S = MASK_S;
    var W = Math.round(ART_W * S), H = Math.round(ART_H * S);
    var lut = new Float32Array(ART_W);
    for (var i = 0; i < ART_W; i++) lut[i] = boundaryAt(theme, i + 0.5);
    function bat(x) {
      if (x <= 0) return lut[0];
      if (x >= ART_W - 1) return lut[ART_W - 1];
      var k = x | 0, f = x - k;
      return lut[k] + (lut[k + 1] - lut[k]) * f;
    }
    var cfg = SUN[theme] || SUN.anime;
    var adx = -cfg.dirX;                 /* 빛이 내려온 위-오른쪽 방향 */
    var out = new Float32Array(W * H);
    for (var py = 0; py < H; py++) {
      var ay = (py + 0.5) / S;
      for (var px = 0; px < W; px++) {
        var ax = (px + 0.5) / S;
        var s = ay - bat(ax);
        if (s < 0) s = 0;
        for (var it = 0; it < 3; it++) {
          var s2 = ay - bat(ax + adx * s);
          if (s2 < 0) s2 = 0;
          s = s2;
        }
        out[py * W + px] = s;
      }
    }
    distCache[key] = out;
    distOrder.push(key);
    while (distOrder.length > 4) { delete distCache[distOrder.shift()]; }
    return out;
  }

  /* 왼쪽 어좌 단 밑(창문이 없는 곳)은 빛이 사라지는 모서리가 보이지 않게 부드럽게 풀어 준다 */
  function latAt(x) {
    return 0.42 + 0.58 * smooth01(170, 520, x);
  }

  function sunMasks(theme, cfg, parts, narrow, rightX) {
    var key = theme + '|' + (narrow ? 'n' + Math.round(rightX || 0) : 'p') + '|' + Math.round(cfg.len || 400);
    if (maskCache[key]) return maskCache[key];
    var S = MASK_S;
    var W = Math.round(ART_W * S), H = Math.round(ART_H * S);
    var span = cfg.len || 400;

    /* 1) 창살 그림자가 앉는 바닥 영역(창호·기둥 투영)의 실루엣 — 한 장 만들어 두고 번짐 폭을 달리해 쓴다 */
    var region = document.createElement('canvas');
    region.width = W; region.height = H;
    var rg = region.getContext('2d');
    if (!rg) return null;
    rg.setTransform(S, 0, 0, S, 0, 0);
    rg.fillStyle = '#fff';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], mp = sunMap(theme, p, cfg);
      var u0 = (p.k === 'pil') ? 0 : 0.03, u1 = (p.k === 'pil') ? 1 : 0.97;
      polyPath(rg, [mp(u0, 0), mp(u1, 0), mp(u1, 1), mp(u0, 1)]);
      rg.fill();
    }

    var defs = {
      near: { w: function (t) { return envAt(t) * (1 - smooth01(0.05, 0.35, t)); }, blur: 9 },
      mid: { w: function (t) { return envAt(t) * smooth01(0.05, 0.35, t) * (1 - smooth01(0.40, 0.80, t)); }, blur: 17 },
      far: { w: function (t) { return envAt(t) * smooth01(0.40, 0.80, t); }, blur: 32 },
      all: { w: function (t) { return envAt(t); }, blur: 13 }
    };

    var out = {};
    for (var name in defs) {
      if (!defs.hasOwnProperty(name)) continue;
      var fn = defs[name].w, rad = defs[name].blur * S;
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var c = cv.getContext('2d');
      if (!c) return null;
      /* 실루엣을 부드럽게 (먼 쪽 구간일수록 넓게 번지게) */
      c.filter = 'blur(' + rad.toFixed(2) + 'px)';
      c.drawImage(region, 0, 0, W, H);
      c.filter = 'none';
      /* 거리 가중치 — 창문 발치에서 빛이 흘러온 대각선 거리로 세기를 정한다.
         (창가 바로 아래가 0 이 아니라 가득 차고, 앞마루로 갈수록 옅어진다) */
      var dist = sunDist(theme, span);
      if (!dist) return null;
      var ramp = document.createElement('canvas');
      ramp.width = W; ramp.height = H;
      var rc = ramp.getContext('2d');
      if (!rc) return null;
      var rimg = rc.createImageData(W, H);
      var rd = rimg.data;
      for (var di = 0; di < dist.length; di++) {
        var lat = latAt(((di % W) + 0.5) / S);
        var aa = clamp(fn(clamp(dist[di] / span, 0, 1)) * lat, 0, 1);
        var d4 = di * 4;
        rd[d4] = 255; rd[d4 + 1] = 255; rd[d4 + 2] = 255; rd[d4 + 3] = aa * 255;
      }
      rc.putImageData(rimg, 0, 0);
      c.globalCompositeOperation = 'destination-in';
      c.drawImage(ramp, 0, 0, W, H);
      c.globalCompositeOperation = 'source-over';
      out[name] = cv;
    }
    maskCache[key] = out;
    maskOrder.push(key);
    while (maskOrder.length > 4) { delete maskCache[maskOrder.shift()]; }
    return out;
  }

  /* ---------- 창살 무늬 한 겹을 번지게 + 거리 마스크 곱해 얹기 ---------- */
  var latTmp = null;
  function latTemp() {
    if (latTmp && latTmp.ctx) return latTmp;
    var c = document.createElement('canvas');
    c.width = Math.round(ART_W * LAT_S); c.height = Math.round(ART_H * LAT_S);
    latTmp = { cv: c, ctx: c.getContext('2d') };
    return latTmp;
  }
  function putLattice(dst, src, blurPx, mask, alpha, op) {
    if (!src || !mask || !(alpha > 0)) return;
    var t = latTemp();
    if (!t || !t.ctx) return;
    var c = t.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, t.cv.width, t.cv.height);
    c.filter = blurPx > 0.05 ? 'blur(' + blurPx.toFixed(2) + 'px)' : 'none';
    c.drawImage(src, 0, 0, src.width, src.height, 0, 0, ART_W, ART_H);
    c.filter = 'none';
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(mask, 0, 0, mask.width, mask.height, 0, 0, ART_W, ART_H);
    c.globalCompositeOperation = 'source-over';
    dst.save();
    dst.globalAlpha = alpha;
    dst.globalCompositeOperation = op;
    dst.drawImage(t.cv, 0, 0, t.cv.width, t.cv.height, 0, 0, ART_W, ART_H);
    dst.restore();
  }

  /* 지금 캔버스에 보이는 그림 좌표 범위 (object-fit:cover + object-position) */
  function visibleArtX(ctx) {
    var cv = ctx.canvas;
    var w = cv.clientWidth || 0, h = cv.clientHeight || 0;
    if (!w || !h) return null;
    var s = Math.max(w / ART_W, h / ART_H);
    var ox = (w - ART_W * s) * focusFrac();
    return { left: -ox / s, right: (w - ox) / s, w: w };
  }

  /* 오른쪽 창호의 창살·트인 개구부·기둥을 마루 위로 이어 내린다 */
  function drawSunLattice(ctx, theme) {
    var cfg = SUN[theme] || SUN.anime;
    var parts = (cfg.parts || []).slice();
    var vx = visibleArtX(ctx);
    var narrow = !!(vx && vx.w <= 640);
    /* 폰처럼 오른쪽 큰 창호가 화면 밖일 때 — 화면 오른쪽 바깥에서 햇살이 비껴들어
       보이는 마루 한가운데를 창살 격자로 물들인다 (화면 밖 광원) */
    if (narrow && vx.right < 1120) {
      /* 창호가 화면 밖(오른쪽)에 있다 — 화면 오른쪽 바깥 큰 창에서 비껴든 햇살이
         보이는 마루 오른쪽 절반을 창살 격자로 물들인다 */
      var rx = Math.round(vx.right);
      parts.push({ k: 'lat', a: rx + 40, b: rx + 250, cols: 6, rows: 8, s: 0.92, len: 520 });
      parts.push({ k: 'lat', a: rx - 330, b: rx - 190, cols: 4, rows: 7, s: 0.62, len: 480 });
    }
    var lc = cfg.light;
    var bufs = latBuffers();
    var LC = bufs.light, SG = bufs.soft, S = bufs.shadow;
    if (!LC.ctx || !SG.ctx || !S.ctx) return;
    LC.ctx.setTransform(LAT_S, 0, 0, LAT_S, 0, 0);
    SG.ctx.setTransform(LAT_S, 0, 0, LAT_S, 0, 0);
    S.ctx.setTransform(LAT_S, 0, 0, LAT_S, 0, 0);
    LC.ctx.clearRect(0, 0, ART_W, ART_H);
    SG.ctx.clearRect(0, 0, ART_W, ART_H);
    S.ctx.clearRect(0, 0, ART_W, ART_H);
    var i, j, k;

    /* 1) 햇빛 — 창살 칸(또렷한 버퍼)과 트인 개구부의 통햇빛(번지는 버퍼) */
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.k === 'pil') continue;
      var map = sunMap(theme, p, cfg);

      if (p.k === 'bay') {
        var qb = [map(0.03, 0.05), map(0.97, 0.05), map(0.97, 1), map(0.03, 1)];
        var gb = SG.ctx.createLinearGradient(0, qb[0][1], 0, qb[3][1]);
        gb.addColorStop(0, rgba(lc, (cfg.bayA * p.s * 0.7).toFixed(3)));
        gb.addColorStop(0.32, rgba(lc, (cfg.bayA * p.s).toFixed(3)));
        gb.addColorStop(0.80, rgba(lc, (cfg.bayA * p.s * 0.45).toFixed(3)));
        gb.addColorStop(1, rgba(lc, 0));
        SG.ctx.globalCompositeOperation = 'lighter';
        SG.ctx.fillStyle = gb;
        polyPath(SG.ctx, qb);
        SG.ctx.fill();
        /* 살이 없으니 길게 뻗는 빛줄기 두어 줄 */
        for (var bi = 0; bi < 3; bi++) {
          var bu0 = 0.12 + bi * 0.30, bu1 = bu0 + 0.20;
          var qt = [map(bu0, 0.05), map(bu1, 0.05), map(bu1, 1), map(bu0, 1)];
          var gt = SG.ctx.createLinearGradient(0, qt[0][1], 0, qt[3][1]);
          gt.addColorStop(0, rgba(lc, 0));
          gt.addColorStop(0.38, rgba(lc, (0.075 * p.s).toFixed(3)));
          gt.addColorStop(1, rgba(lc, 0));
          SG.ctx.fillStyle = gt;
          polyPath(SG.ctx, qt);
          SG.ctx.fill();
        }
        continue;
      }

      /* 창살 격자 — 살 폭만큼 물러난 반듯한 빛칸 (칸 가장자리가 뭉개지지 않게
         칸 안에서는 밝기를 거의 그대로 두고, 창가에서 먼 줄만 조금씩 옅게) */
      var rows = p.rows || 6, cols = p.cols || 3;
      var inU = (p.insetU != null ? p.insetU : cfg.insetU);
      var inV = (p.insetV != null ? p.insetV : cfg.insetV);
      LC.ctx.globalCompositeOperation = 'lighter';
      for (var ri = 0; ri < rows; ri++) {
        var t0 = sunRow(ri, rows), t1 = sunRow(ri + 1, rows);
        var gt0 = t0 + (t1 - t0) * inV, gt1 = t1 - (t1 - t0) * inV;
        var tm = (t0 + t1) * 0.5;
        var fade = 0.92 - 0.40 * tm;                    /* 창가에서 먼 줄은 조금 옅게 */
        for (j = 0; j < cols; j++) {
          var u0 = (j + inU) / cols, u1 = (j + 1 - inU) / cols;
          var a = cfg.cellA * p.s * fade * (0.86 + 0.28 * rand(i * 13 + ri, j * 29 + 5));
          /* 맨 앞 줄은 살그머니 옅어져 빛이 끊긴 자리가 칼로 자른 듯 보이지 않게 */
          if (tm > 0.80) a *= 1 - ((tm - 0.80) / 0.20) * 0.55;
          /* 폰처럼 창가가 화면 밖일 때는 앞마루 끝에서도 살집이 사라지지 않게 바닥값을 남긴다 */
          if (narrow) {
            var floorA = 0.10 * p.s;
            if (a < floorA) a = floorA;
          }
          if (a > 0.85) a = 0.85;
          var qq = [map(u0, gt0), map(u1, gt0), map(u1, gt1), map(u0, gt1)];
          var gq = LC.ctx.createLinearGradient(0, qq[0][1], 0, qq[3][1]);
          gq.addColorStop(0, rgba(lc, a.toFixed(3)));
          gq.addColorStop(1, rgba(lc, (a * 0.87).toFixed(3)));
          LC.ctx.fillStyle = gq;
          polyPath(LC.ctx, qq);
          LC.ctx.fill();
        }
      }
    }

    /* 2) 살 그림자 · 기둥 그림자 띠 — 빛칸 사이 틈에 정확히 앉는 어두운 살 */
    S.ctx.globalCompositeOperation = 'source-over';
    S.ctx.lineCap = 'butt';
    for (i = 0; i < parts.length; i++) {
      var pp = parts[i];
      var pm2 = sunMap(theme, pp, cfg);

      if (pp.k === 'pil') {
        var pq = [pm2(0, 0), pm2(1, 0), pm2(1, 1), pm2(0, 1)];
        var gc = S.ctx.createLinearGradient(pq[0][0], pq[0][1], pq[1][0], pq[1][1]);
        var pa = cfg.pillarA * pp.s;
        gc.addColorStop(0, cfg.pillar + '0)');
        gc.addColorStop(0.20, cfg.pillar + (pa * 0.55).toFixed(3) + ')');
        gc.addColorStop(0.5, cfg.pillar + pa.toFixed(3) + ')');
        gc.addColorStop(0.80, cfg.pillar + (pa * 0.55).toFixed(3) + ')');
        gc.addColorStop(1, cfg.pillar + '0)');
        S.ctx.fillStyle = gc;
        polyPath(S.ctx, pq);
        S.ctx.fill();
        continue;
      }
      if (pp.k !== 'lat') continue;

      var rn = pp.rows || 6, cn = pp.cols || 3;
      var mullA = cfg.mullA * pp.s;
      S.ctx.fillStyle = cfg.mull + mullA.toFixed(3) + ')';
      /* 세로 살 — 칸 폭에 맞춘 폭으로 창가부터 앞까지 곧게 */
      var hu = (cfg.mullU / cn) * 0.5;
      for (var sc = 1; sc < cn; sc++) {
        var uu = sc / cn;
        var sq = [pm2(uu - hu, 0), pm2(uu + hu, 0), pm2(uu + hu, 1), pm2(uu - hu, 1)];
        polyPath(S.ctx, sq);
        S.ctx.fill();
      }
      /* 가로 살 — 그 줄 높이에 맞춘 폭 (앞으로 갈수록 두꺼워진다) */
      for (var sj = 1; sj < rn; sj++) {
        var tt = sunRow(sj, rn);
        var tp = sunRow(sj - 1, rn), tn = sunRow(sj + 1, rn);
        var hv = ((tn - tp) * 0.5) * cfg.mullV * 0.5;
        var hq = [pm2(0, tt - hv), pm2(1, tt - hv), pm2(1, tt + hv), pm2(0, tt + hv)];
        polyPath(S.ctx, hq);
        S.ctx.fill();
      }
      /* 창틀 테두리 — 창 양옆 (살보다 조금 두껍게) */
      var he = (cfg.mullU / cn) * 0.85;
      for (k = 0; k < 2; k++) {
        var ue = k ? 1 : 0;
        var eq = [pm2(ue - he, 0), pm2(ue + he, 0), pm2(ue + he, 1), pm2(ue - he, 1)];
        polyPath(S.ctx, eq);
        S.ctx.fill();
      }
    }

    /* 3) 마루 위에 얹기 — 창가(위)에서는 또렷하고, 창에서 멀어져 앞마루로 갈수록
          빛이 회절·산란하듯 테두리가 풀리고 투명해진다.
          같은 무늬를 세 겹(또렷·중간·넓게 번짐)으로 그려 거리 마스크로 겹치고,
          경계선(FLOOR_TOP) 바로 밑에서는 0 에서 서서히 차오르게 해
          위쪽 배경 그림의 바닥 반사와 칼로 자른 듯 끊기지 않게 이어 준다. */
    ctx.save();
    var masks = sunMasks(theme, cfg, parts, narrow, vx ? vx.right : 0);
    if (masks) {
      var blurs = cfg.blur || [cfg.soft, cfg.soft + 2.4, cfg.soft + 7.4];
      var laA = cfg.lightA || [1, 0.88, 0.64];
      var shA = cfg.shadowA || [1, 0.84, 0.54];
      putLattice(ctx, LC.cv, blurs[0], masks.near, laA[0], 'screen');
      putLattice(ctx, LC.cv, blurs[1], masks.mid, laA[1], 'screen');
      putLattice(ctx, LC.cv, blurs[2], masks.far, laA[2], 'screen');
      /* 빛다운 번짐 한 겹 */
      putLattice(ctx, LC.cv, cfg.glow || 7, masks.all, cfg.glowA, 'screen');
      /* 트여 있는 개구부의 통햇빛 */
      putLattice(ctx, SG.cv, 4.5, masks.all, 1, 'screen');
      /* 살 그림자 — 빛칸보다 조금 더 또렷하게, 앞으로 갈수록 부드럽게 풀리며 옅어진다 */
      putLattice(ctx, S.cv, blurs[0] * 0.9, masks.near, shA[0], 'source-over');
      putLattice(ctx, S.cv, blurs[1] * 0.9, masks.mid, shA[1], 'source-over');
      putLattice(ctx, S.cv, blurs[2] * 0.9, masks.far, shA[2], 'source-over');
    } else {
      /* 마스크를 못 만들면 예전처럼 한 겹으로 */
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = 'blur(' + bl(cfg.soft) + ')';
      ctx.drawImage(LC.cv, 0, 0, LC.cv.width, LC.cv.height, 0, 0, ART_W, ART_H);
      ctx.globalAlpha = cfg.glowA;
      ctx.filter = 'blur(' + bl(cfg.glow) + ')';
      ctx.drawImage(LC.cv, 0, 0, LC.cv.width, LC.cv.height, 0, 0, ART_W, ART_H);
      ctx.globalAlpha = 1;
      ctx.filter = 'blur(' + bl(5.5) + ')';
      ctx.drawImage(SG.cv, 0, 0, SG.cv.width, SG.cv.height, 0, 0, ART_W, ART_H);
      ctx.filter = 'blur(' + bl(0.85) + ')';
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(S.cv, 0, 0, S.cv.width, S.cv.height, 0, 0, ART_W, ART_H);
      ctx.filter = 'none';
    }
    ctx.restore();
  }

  function drawWood(ctx, theme) {
    var cfg = TONE[theme] || TONE.anime;
    var vp = VP[theme] || VP.anime;
    var topY = 330;
    var kTop = (topY - vp.y) / (ART_H - vp.y);
    var pitch = cfg.pitch;

    ctx.save();
    floorPath(ctx, theme);
    ctx.clip();

    /* 1) 바탕 — 실측 색 지도(가로) */
    var hg = ctx.createLinearGradient(0, 0, ART_W, 0);
    for (var mi = 0; mi < cfg.map.length; mi++) {
      var m = cfg.map[mi];
      hg.addColorStop(clamp(m[0] / ART_W, 0, 1), 'rgb(' + m[1] + ',' + m[2] + ',' + m[3] + ')');
    }
    ctx.fillStyle = hg;
    ctx.fillRect(0, 300, ART_W, ART_H - 300);

    /* 2) 널빤지 — 소실점에서 앞쪽으로 부채꼴로 뻗되, 널 색은 색 지도에서 뽑아 이웃과 이어지게 */
    var idx = 0;
    for (var xb = -1600; xb < ART_W + 1600; xb += pitch, idx++) {
      var xb2 = xb + pitch;
      var xc = (xb + xb2) * 0.5;
      var t1x = vp.x + (xb - vp.x) * kTop, t2x = vp.x + (xb2 - vp.x) * kTop;
      var base = toneAt(theme, clamp(xc, 0, ART_W));
      var k = 1 + (rand(idx, 1) - 0.5) * cfg.plankVar + ((idx % 2) ? -0.035 : 0.035);
      /* 널마다 붉은기를 미세하게 달리해 자단 옻칠의 결을 살린다 */
      var kr = 1 + (rand(idx, 2) - 0.5) * (cfg.plankRed || 0);

      ctx.beginPath();
      ctx.moveTo(xb, ART_H);
      ctx.lineTo(xb2, ART_H);
      ctx.lineTo(t2x, topY);
      ctx.lineTo(t1x, topY);
      ctx.closePath();
      var pg = ctx.createLinearGradient(0, topY, 0, ART_H);
      pg.addColorStop(0, tint(base, k * 0.94, kr));
      pg.addColorStop(0.42, tint(base, k * 1.00, kr));
      pg.addColorStop(1, tint(base, k * 1.05, kr));
      ctx.fillStyle = pg;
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

    /* 3) 앞마루로 내려올수록 밝아지는 빛 — 벽 밑은 어둡고 가까운 마루는 환하다
          (붉은 옻칠 톤이 앞까지 이어지도록 밝기 폭과 붉은기를 함께 맞춤) */
    ctx.globalCompositeOperation = 'screen';
    var lift = ctx.createLinearGradient(0, 400, 0, ART_H);
    lift.addColorStop(0, 'rgba(0,0,0,0)');
    lift.addColorStop(0.40, rgba(cfg.liftC, (cfg.lift * 0.35).toFixed(3)));
    lift.addColorStop(1, rgba(cfg.liftC, cfg.lift.toFixed(3)));
    ctx.fillStyle = lift;
    ctx.fillRect(0, 300, ART_W, ART_H - 300);

    /* 4) 창가에서 들어오는 빛 — 마루 오른쪽이 환하다 */
    var lc = cfg.light;
    var lg = ctx.createRadialGradient(1400, 430, 40, 1400, 430, 820);
    lg.addColorStop(0, rgba(lc, cfg.lightMax.toFixed(2)));
    lg.addColorStop(0.45, rgba(lc, (cfg.lightMax * 0.38).toFixed(2)));
    lg.addColorStop(1, rgba(lc, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(0, 300, ART_W, ART_H - 300);

    /* 5) 창호·등잔이 마루에 길게 비친 반사 — 옻칠면의 세로 광택 */
    var rf = cfg.reflect || [];
    for (var ri2 = 0; ri2 < rf.length; ri2++) {
      var r = rf[ri2];
      ctx.filter = 'blur(' + bl(r.blur) + ')';
      var rg2 = ctx.createLinearGradient(0, r.top, 0, r.top + r.len);
      rg2.addColorStop(0, rgba(r.c, r.a.toFixed(3)));
      rg2.addColorStop(0.35, rgba(r.c, (r.a * 0.62).toFixed(3)));
      rg2.addColorStop(1, rgba(r.c, 0));
      ctx.fillStyle = rg2;
      ctx.beginPath();
      ctx.moveTo(r.x - r.w * 0.5, r.top);
      ctx.lineTo(r.x + r.w * 0.5, r.top);
      ctx.lineTo(r.x + r.w * 0.5 + r.skew, r.top + r.len);
      ctx.lineTo(r.x - r.w * 0.5 + r.skew, r.top + r.len);
      ctx.closePath();
      ctx.fill();
    }

    /* 6) 빛줄기가 닿은 자리 — 마루 위 햇빛 반사 패치 */
    ctx.filter = 'blur(' + bl(26) + ')';
    var patches = BEAMS[theme] || BEAMS.anime;
    for (var pi = 0; pi < patches.length; pi++) {
      var pb = beamQuad(patches[pi]);
      ctx.beginPath();
      ctx.moveTo(pb[3][0] - 20, ART_H);
      ctx.lineTo(pb[2][0] + 20, ART_H);
      ctx.lineTo(pb[2][0] + 60, 640);
      ctx.lineTo(pb[3][0] - 60, 640);
      ctx.closePath();
      ctx.fillStyle = rgba(lc, (0.026 + 0.010 * rand(pi, 3)) * cfg.beamK);
      ctx.fill();
    }
    /* 창호 반사 — 새 창살 그림자가 그 자리를 이어받으므로 길게 늘인 막대는 거둔다 */
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';

    /* 6-b) 창살 빛·그림자 — 오른쪽 창호 구조(창살 창·트인 개구부·기둥)를 그대로 따라
           마루 대각선 아래로 이어 내린다. 앞으로 올수록 칸이 커지고 넓게 벌어진다. */
    drawSunLattice(ctx, theme);

    /* 7) 옻칠한 마루의 얇은 광택 (노란기 대신 붉은 옻칠 빛) */
    ctx.globalCompositeOperation = 'screen';
    var gl = ctx.createLinearGradient(0, 470, 0, ART_H);
    gl.addColorStop(0, 'rgba(255,190,132,0)');
    gl.addColorStop(0.34, 'rgba(255,180,118,' + (cfg.gloss * 0.55).toFixed(3) + ')');
    gl.addColorStop(0.72, 'rgba(255,168,104,' + (cfg.gloss * 0.30).toFixed(3) + ')');
    gl.addColorStop(1, 'rgba(255,156,94,' + cfg.gloss.toFixed(3) + ')');
    ctx.fillStyle = gl;
    ctx.fillRect(0, 300, ART_W, ART_H - 300);
    ctx.globalCompositeOperation = 'source-over';

    /* 8) 경계 잇기 — 배경 그림 픽셀을 되비쳐 앞마루와 뒤 배경을 한 몸으로
          (마루 클립 밖에서 그려 경계선 위 3px까지 덮는다 — 위쪽 1px 가로줄 방지) */
    ctx.restore();
    drawSeamBand(ctx, theme);
  }

  /* ---------- 빛줄기 · 빛 입자 ---------- */
  function drawBeams(ctx, theme) {
    var cfg = TONE[theme] || TONE.anime;
    var lc = cfg.light;
    var K = cfg.beamK;
    var beams = BEAMS[theme] || BEAMS.anime;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    /* 창호지 전체가 환하게 번지는 빛 */
    var wg = ctx.createRadialGradient(1420, 250, 40, 1420, 250, 560);
    wg.addColorStop(0, rgba(lc, 0.16));
    wg.addColorStop(0.5, rgba(lc, 0.045));
    wg.addColorStop(1, rgba(lc, 0));
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, ART_W, ART_H);

    for (var i = 0; i < beams.length; i++) {
      var q = beamQuad(beams[i]);

      /* 빛기둥 몸통 — 창호에서 마루로 내려앉는 대각선 */
      var g = ctx.createLinearGradient(q[0][0], q[0][1], q[2][0], q[2][1]);
      g.addColorStop(0, rgba(lc, (0.02 * K).toFixed(3)));
      g.addColorStop(0.22, rgba(lc, ((0.13 + i * 0.008) * K).toFixed(3)));
      g.addColorStop(0.52, rgba(lc, ((0.17 + i * 0.010) * K).toFixed(3)));
      /* 마루에 닿기 전에 빛줄기를 거둔다 — 바닥은 창살 그림자가 이어받는다 */
      g.addColorStop(0.70, rgba(lc, (0.04 * K).toFixed(3)));
      g.addColorStop(1, rgba(lc, 0));
      ctx.filter = 'blur(' + bl(8) + ')';
      ctx.fillStyle = g;
      beamPath(ctx, q);
      ctx.fill();

      /* 가운데 밝은 심 */
      var cx0 = q[0][0] * 0.66 + q[1][0] * 0.34, cx1 = q[0][0] * 0.34 + q[1][0] * 0.66;
      var bx0 = q[3][0] * 0.66 + q[2][0] * 0.34, bx1 = q[3][0] * 0.34 + q[2][0] * 0.66;
      var g2 = ctx.createLinearGradient(0, q[0][1], 0, ART_H);
      g2.addColorStop(0, rgba(lc, (0.015 * K).toFixed(3)));
      g2.addColorStop(0.45, rgba(lc, (0.14 * K).toFixed(3)));
      g2.addColorStop(0.66, rgba(lc, (0.03 * K).toFixed(3)));
      g2.addColorStop(1, rgba(lc, 0));
      ctx.filter = 'blur(' + bl(4.5) + ')';
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.moveTo(cx0, q[0][1]);
      ctx.lineTo(cx1, q[0][1]);
      ctx.lineTo(bx1, ART_H);
      ctx.lineTo(bx0, ART_H);
      ctx.closePath();
      ctx.fill();

      /* 마루에 닿는 빛 웅덩이 — 창살 그림자를 덮지 않을 만큼만 엹게 */
      var mx = (q[3][0] + q[2][0]) / 2;
      ctx.filter = 'blur(' + bl(30) + ')';
      var mg = ctx.createRadialGradient(mx, ART_H - 30, 6, mx, ART_H - 30, 130);
      mg.addColorStop(0, rgba(lc, (0.045 * K).toFixed(3)));
      mg.addColorStop(1, rgba(lc, 0));
      ctx.fillStyle = mg;
      ctx.fillRect(mx - 160, ART_H - 180, 320, 180);
    }
    ctx.filter = 'none';
    ctx.restore();
  }

  /* ---------- 좌표 맞춤 (object-fit:cover + object-position) ---------- */
  var DPR = 1;
  /* 캔버스 1장에 차지하는 그림 1단위의 픽셀 수 — blur() 반경을 여기에 맞춰
     화면(폰·PC) 배율이 달라도 같은 정도로 번지게 한다 */
  var SCALE = 1;
  function bl(v) {
    return Math.max(0.5, v * (SCALE || 1)).toFixed(2) + 'px';
  }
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
    SCALE = s * DPR;
    var ox = (w - ART_W * s) * focusFrac();
    var oy = (h - ART_H * s) * 0.5;
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    return ctx;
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

    /* 배경 그림을 미리 읽어 둔다 (경계 잇기용) */
    loadedImage(bgSrc(themeName()));
    loadedImage('assets/themes/' + themeName() + '/' + (seatedNow() ? 'room.jpg' : 'room-seated.jpg'));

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
        (seatedNow() ? 'seat' : 'stand') + '|' +
        palace.clientWidth + 'x' + palace.clientHeight;
      if (s2 !== sig) { sig = s2; schedule(); }
    }, 700);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
