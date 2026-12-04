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

  /* 빛·그림자를 모아 그리는 반투명 캔버스 (그림 좌표 0.5배) */
  var latBufs = null;
  function latBuffers() {
    if (latBufs) return latBufs;
    function mk() {
      var c = document.createElement('canvas');
      c.width = Math.round(ART_W * 0.5);
      c.height = Math.round(ART_H * 0.5);
      var x = c.getContext('2d');
      if (x) {
        x.setTransform(0.5, 0, 0, 0.5, 0, 0);
        x.clearRect(0, 0, ART_W, ART_H);
      }
      return { cv: c, ctx: x };
    }
    latBufs = { light: mk(), shadow: mk() };
    return latBufs;
  }

  /* 오른쪽 창호의 창살·트인 개구부·기둥을 마루 위로 이어 내린다 */
  function drawSunLattice(ctx, theme) {
    var cfg = SUN[theme] || SUN.anime;
    var parts = cfg.parts || [];
    var lc = cfg.light;
    var bufs = latBuffers();
    var L = bufs.light, S = bufs.shadow;
    if (!L.ctx || !S.ctx) return;
    L.ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    S.ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    L.ctx.clearRect(0, 0, ART_W, ART_H);
    S.ctx.clearRect(0, 0, ART_W, ART_H);
    L.ctx.globalCompositeOperation = 'lighter';
    var i, j;

    /* 1) 햇빛 — 창살 칸과 트인 개구부의 통햇빛 */
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.k === 'pil') continue;
      var map = sunMap(theme, p, cfg);

      if (p.k === 'bay') {
        var qb = [map(0.03, 0.05), map(0.97, 0.05), map(0.97, 1), map(0.03, 1)];
        var gb = L.ctx.createLinearGradient(0, qb[0][1], 0, qb[3][1]);
        gb.addColorStop(0, rgba(lc, (cfg.bayA * p.s * 0.7).toFixed(3)));
        gb.addColorStop(0.32, rgba(lc, (cfg.bayA * p.s).toFixed(3)));
        gb.addColorStop(0.80, rgba(lc, (cfg.bayA * p.s * 0.45).toFixed(3)));
        gb.addColorStop(1, rgba(lc, 0));
        L.ctx.fillStyle = gb;
        polyPath(L.ctx, qb);
        L.ctx.fill();
        /* 살이 없으니 길게 뻗는 빛줄기 두어 줄 */
        for (var bi = 0; bi < 3; bi++) {
          var bu0 = 0.12 + bi * 0.30, bu1 = bu0 + 0.20;
          var qt = [map(bu0, 0.05), map(bu1, 0.05), map(bu1, 1), map(bu0, 1)];
          var gt = L.ctx.createLinearGradient(0, qt[0][1], 0, qt[3][1]);
          gt.addColorStop(0, rgba(lc, 0));
          gt.addColorStop(0.38, rgba(lc, (0.055 * p.s).toFixed(3)));
          gt.addColorStop(1, rgba(lc, 0));
          L.ctx.fillStyle = gt;
          polyPath(L.ctx, qt);
          L.ctx.fill();
        }
        continue;
      }

      /* 창살 격자 — 살 폭만큼 띄운 빛칸 */
      var rows = p.rows || 6, cols = p.cols || 3;
      for (var ri = 0; ri < rows; ri++) {
        var t0 = sunRow(ri, rows), t1 = sunRow(ri + 1, rows);
        var gt0 = t0 + (t1 - t0) * 0.09, gt1 = t1 - (t1 - t0) * 0.09;
        var tm = (t0 + t1) * 0.5;
        var fade = Math.pow(1 - tm, 0.80);            /* 창가에서 멀어질수록 옅게 */
        for (j = 0; j < cols; j++) {
          var u0 = (j + 0.11) / cols, u1 = (j + 0.89) / cols;
          var a = cfg.cellA * p.s * fade * (0.70 + 0.62 * rand(i * 13 + ri, j * 29 + 5));
          if (a <= 0.004) continue;
          if (a > 0.55) a = 0.55;
          var qq = [map(u0, gt0), map(u1, gt0), map(u1, gt1), map(u0, gt1)];
          var gq = L.ctx.createLinearGradient(0, qq[0][1], 0, qq[3][1]);
          gq.addColorStop(0, rgba(lc, a.toFixed(3)));
          gq.addColorStop(1, rgba(lc, (a * 0.62).toFixed(3)));
          L.ctx.fillStyle = gq;
          polyPath(L.ctx, qq);
          L.ctx.fill();
        }
      }
    }
    L.ctx.globalCompositeOperation = 'source-over';

    /* 2) 살 그림자 · 기둥 그림자 띠 — 마루를 가르는 어두운 띠 */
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
      var w = pp.b - pp.a;
      S.ctx.strokeStyle = cfg.mull + (cfg.mullA * pp.s).toFixed(3) + ')';
      S.ctx.fillStyle = cfg.mull + (cfg.mullA * pp.s).toFixed(3) + ')';
      /* 가로 살 그림자 */
      for (var sj = 1; sj < rn; sj++) {
        var tt = sunRow(sj, rn);
        var sa = pm2(0, tt), sb = pm2(1, tt);
        S.ctx.lineWidth = 0.9 + 2.6 * tt;
        S.ctx.beginPath(); S.ctx.moveTo(sa[0], sa[1]); S.ctx.lineTo(sb[0], sb[1]); S.ctx.stroke();
      }
      /* 세로 살 그림자 — 앞으로 갈수록 굵어지게 사다리꼴로 */
      for (var sc = 1; sc < cn; sc++) {
        var uu = sc / cn;
        var hn = 0.55 / w, hf = 1.55 / w;
        var sq = [pm2(uu - hn, 0), pm2(uu + hn, 0), pm2(uu + hf, 1), pm2(uu - hf, 1)];
        polyPath(S.ctx, sq);
        S.ctx.fill();
      }
      /* 창틀 테두리 — 창 양옆 */
      for (var edge = 0; edge < 2; edge++) {
        var ue = edge ? 1 : 0;
        var du = (edge ? -1 : 1) * 1.6 / w;
        var eq = [pm2(ue, 0), pm2(ue + du, 0), pm2(ue + du, 1), pm2(ue, 1)];
        polyPath(S.ctx, eq);
        S.ctx.fill();
      }
    }

    /* 3) 마루 위에 얹기 — 빛은 screen, 그림자는 그대로 */
    ctx.save();
    ctx.filter = 'blur(' + bl(cfg.soft) + ')';
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(L.cv, 0, 0, L.cv.width, L.cv.height, 0, 0, ART_W, ART_H);
    ctx.filter = 'blur(' + bl(0.9) + ')';
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(S.cv, 0, 0, S.cv.width, S.cv.height, 0, 0, ART_W, ART_H);
    ctx.filter = 'none';
    ctx.restore();
  }

