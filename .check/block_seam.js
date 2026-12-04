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
      var sy = clamp(Math.round(b) - H, 0, Math.max(0, (img.naturalHeight || ART_H) - H));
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
    ctx.save();
    for (var x = 0; x < ART_W; x += step) {
      var b = boundaryAt(theme, x + step * 0.5);
      ctx.drawImage(band, x, 0, step, H, x, Math.round(b), step, H);
    }
    ctx.restore();
    return true;
  }
