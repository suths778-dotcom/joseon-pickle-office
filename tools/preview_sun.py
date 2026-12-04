#!/usr/bin/env python3
"""floor-sun.js 창살 격자 미리보기 — 실제 JS 의 SUN/TONE/FLOOR_TOP 설정과
sunMap/homography/sunRow 좌표계를 dukpy 로 그대로 불러 PIL 로 그린다.

canvas 2D 의 gradient/합성/blur 를 근사해, 라이브에 올리기 전에
'창살 네모 칸이 읽히는가'를 빠르게 판단하는 용도. 최종 판정은 라이브 스크린샷.

사용: python3 tools/preview_sun.py anime  [out.png]
"""
import json
import re
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import dukpy

SRC = 'assets/floor-sun.js'
ART_W, ART_H = 1600, 900
LAT_S = float(__import__('os').environ.get('LAT_S', '1.0'))


def grab_block(src, name):
    """`var NAME = {` ... 짝이 맞는 `};` 까지 잘라 낸다."""
    m = re.search(r'\bvar\s+' + name + r'\s*=\s*\{', src)
    if not m:
        raise SystemExit('not found: ' + name)
    i = src.index('{', m.start())
    depth = 0
    j = i
    while j < len(src):
        c = src[j]
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                break
        elif c == "'" or c == '"':
            q = c
            j += 1
            while j < len(src) and src[j] != q:
                j += 2 if src[j] == '\\' else 1
        j += 1
    return src[i:j + 1]


def load_cfg(theme):
    src = open(SRC, encoding='utf-8').read()
    cfg = {}
    for name in ('SUN', 'TONE', 'FLOOR_TOP', 'BEAMS'):
        blk = grab_block(src, name)
        js = 'var ' + name + ' = ' + blk + '; JSON.stringify(' + name + ');'
        cfg[name] = json.loads(dukpy.evaljs(js))
    # sunRow / homography / sunMap 은 파이썬으로 옮긴다(아래)
    return cfg['SUN'][theme], cfg['TONE'][theme], cfg['FLOOR_TOP'][theme], cfg['BEAMS'][theme]


def sunRow(i, n):
    r = 1.16
    return (r ** i - 1) / (r ** n - 1)


def homography(P0, P1, P2, P3):
    dx1 = P1[0] - P2[0]; dx2 = P3[0] - P2[0]; dx3 = P0[0] - P1[0] + P2[0] - P3[0]
    dy1 = P1[1] - P2[1]; dy2 = P3[1] - P2[1]; dy3 = P0[1] - P1[1] + P2[1] - P3[1]
    g = h = 0.0
    den = dx1 * dy2 - dx2 * dy1
    if (dx3 != 0 or dy3 != 0) and abs(den) > 1e-9:
        g = (dx3 * dy2 - dx2 * dy3) / den
        h = (dx1 * dy3 - dx3 * dy1) / den
    a = P1[0] - P0[0] + g * P1[0]
    b = P3[0] - P0[0] + h * P3[0]
    c = P0[0]
    d = P1[1] - P0[1] + g * P1[1]
    e = P3[1] - P0[1] + h * P3[1]
    f = P0[1]

    def fn(u, v):
        w = g * u + h * v + 1
        if not w:
            w = 1e-6
        return ((a * u + b * v + c) / w, (d * u + e * v + f) / w)
    return fn


def boundary_at(poly, x):
    if x <= poly[0][0]:
        return poly[0][1]
    for i in range(1, len(poly)):
        if x <= poly[i][0]:
            a, b = poly[i - 1], poly[i]
            return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    return poly[-1][1]


def sun_map(poly, p, cfg):
    w = p['b'] - p['a']
    ln = p.get('len', cfg['len'])
    farW = p.get('farW', cfg['farW'])
    tilt = p.get('tilt', cfg['tilt'])
    yL = p['y'] if p.get('y') is not None else boundary_at(poly, (p['a'] + p['b']) * 0.5) + 3
    yR = yL + tilt * w
    ex = (farW - 1) * w * 0.5
    P0 = (p['a'], yL)
    P1 = (p['b'], yR)
    P3 = (P0[0] + cfg['dirX'] * ln - ex, P0[1] + ln - tilt * ex)
    P2 = (P1[0] + cfg['dirX'] * ln + ex, P1[1] + ln + tilt * ex)
    return homography(P0, P1, P2, P3)


def rand(i, j):
    x = np.sin(i * 127.1 + j * 311.7) * 43758.5453
    return x - np.floor(x)


# ---------- 래스터 도구 ----------
def grad_alpha(y, y0, y1, stops):
    """stops: [(t, a), ...] — y0..y1 사이 t 로 보간한 alpha (numpy 배열)"""
    t = np.clip((y - y0) / (y1 - y0 if y1 != y0 else 1e-6), 0, 1)
    out = np.zeros_like(t)
    for k in range(len(stops) - 1):
        t0, a0 = stops[k]
        t1, a1 = stops[k + 1]
        m = (t >= t0) & (t <= t1)
        if t1 == t0:
            continue
        out[m] = a0 + (a1 - a0) * (t[m] - t0) / (t1 - t0)
    return out


class Layer:
    """alpha 누적 레이어 (additive) — 색은 한 가지(light 또는 mull)만 쓴다."""

    def __init__(self, w, h, ss=2):
        self.w, self.h, self.ss = w, h, ss
        self.a = np.zeros((h, w), np.float32)

    def poly(self, pts, alpha):
        """pts: [(x,y)...], alpha: float 또는 (y)->배열"""
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        x0 = max(0, int(np.floor(min(xs))) - 2); x1 = min(self.w, int(np.ceil(max(xs))) + 2)
        y0 = max(0, int(np.floor(min(ys))) - 2); y1 = min(self.h, int(np.ceil(max(ys))) + 2)
        if x1 <= x0 or y1 <= y0:
            return
        ss = self.ss
        img = Image.new('L', ((x1 - x0) * ss, (y1 - y0) * ss), 0)
        d = ImageDraw.Draw(img)
        d.polygon([((p[0] - x0) * ss, (p[1] - y0) * ss) for p in pts], fill=255)
        m = np.asarray(img.resize((x1 - x0, y1 - y0), Image.BOX), np.float32) / 255.0
        if np.isscalar(alpha):
            av = np.full((y1 - y0, x1 - x0), float(alpha), np.float32)
        else:
            arr = np.asarray(alpha)
            if arr.ndim == 1:
                av = arr[y0:y1, None]
            else:
                av = arr[y0:y1, x0:x1]
        self.a[y0:y1, x0:x1] += m * av

    def line(self, p0, p1, width, alpha):
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        ln = max(1e-3, (dx * dx + dy * dy) ** 0.5)
        nx, ny = -dy / ln * width / 2, dx / ln * width / 2
        quad = [(p0[0] + nx, p0[1] + ny), (p1[0] + nx, p1[1] + ny),
                (p1[0] - nx, p1[1] - ny), (p0[0] - nx, p0[1] - ny)]
        self.poly(quad, alpha)


def base_floor(theme, tone):
    """drawWood 바탕 근사 — 가로 색 지도 + 앞마루 lift + 창가 빛 + 광택 + 반사"""
    xs = np.arange(ART_W, dtype=np.float32)
    stops = tone['map']
    base = np.zeros((ART_H, ART_W, 3), np.float32)
    for ch in range(3):
        px = [s[0] for s in stops]; pv = [s[ch + 1] for s in stops]
        base[:, :, ch] = np.interp(xs, px, pv)[None, :]
    yy = np.arange(ART_H, dtype=np.float32)

    def screen(b, c, a):
        sc = 255.0 - (255.0 - b) * (255.0 - c) / 255.0
        return b * (1 - a) + sc * a

    liftC = tone['liftC']
    la = grad_alpha(yy, 400, 900, [(0, 0), (0.40, tone['lift'] * 0.35), (1, tone['lift'])])
    for ch in range(3):
        base[:, :, ch] = screen(base[:, :, ch], liftC[ch], la[:, None])

    lc = tone['light']
    X, Y = np.meshgrid(xs, yy)
    r = np.sqrt((X - 1400) ** 2 + (Y - 430) ** 2)
    t = np.clip((r - 40) / 780, 0, 1)
    aa = np.where(t < 0.45,
                  tone['lightMax'] + (tone['lightMax'] * 0.38 - tone['lightMax']) * (t / 0.45),
                  (tone['lightMax'] * 0.38) * (1 - (t - 0.45) / 0.55))
    aa = np.clip(aa, 0, 1)
    for ch in range(3):
        base[:, :, ch] = screen(base[:, :, ch], lc[ch], aa)

    ga = grad_alpha(yy, 470, 900, [(0, 0), (0.34, tone['gloss'] * 0.55), (0.72, tone['gloss'] * 0.30), (1, tone['gloss'])])
    for ch in range(3):
        base[:, :, ch] = screen(base[:, :, ch], [255, 180, 118][ch], ga[:, None])

    # 옻칠 반사 — 세로로 길게 번진 빛 (blur 큼)
    for rf in tone['reflect']:
        lay = Layer(ART_W, ART_H, 1)
        top, ln = rf['top'], rf['len']
        q = [(rf['x'] - rf['w'] / 2, top), (rf['x'] + rf['w'] / 2, top),
             (rf['x'] + rf['w'] / 2 + rf['skew'], top + ln), (rf['x'] - rf['w'] / 2 + rf['skew'], top + ln)]
        a = grad_alpha(yy, top, top + ln, [(0, rf['a']), (0.35, rf['a'] * 0.62), (1, 0)])
        lay.poly(q, a)
        img = Image.fromarray(np.clip(lay.a * 255, 0, 255).astype(np.uint8), mode='L').filter(ImageFilter.GaussianBlur(rf['blur'] * 0.5))
        aa2 = np.asarray(img, np.float32) / 255.0
        for ch in range(3):
            base[:, :, ch] = screen(base[:, :, ch], rf['c'][ch], np.clip(aa2, 0, 1))
    return base


def draw_lattice(cfg, tone, poly, theme, visible_right=None, narrow=False, visible_left=0):
    parts = [dict(p) for p in cfg['parts']]
    if narrow and (visible_right or 0) < 1120:
        rx = int(round(visible_right))
        parts.append({'k': 'lat', 'a': rx + 40, 'b': rx + 250, 'cols': 6, 'rows': 8, 's': 0.92, 'len': 520})
        parts.append({'k': 'lat', 'a': rx - 330, 'b': rx - 190, 'cols': 4, 'rows': 7, 's': 0.62, 'len': 480})
    lc = cfg['light']
    yy = np.arange(ART_H, dtype=np.float32)
    LC = Layer(ART_W, ART_H, 2)
    SG = Layer(ART_W, ART_H, 2)
    S = Layer(ART_W, ART_H, 2)

    for i, p in enumerate(parts):
        if p['k'] == 'pil':
            continue
        mp = sun_map(poly, p, cfg)
        if p['k'] == 'bay':
            qb = [mp(0.03, 0.05), mp(0.97, 0.05), mp(0.97, 1), mp(0.03, 1)]
            gb = grad_alpha(yy, qb[0][1], qb[3][1],
                            [(0, cfg['bayA'] * p['s'] * 0.7), (0.32, cfg['bayA'] * p['s']),
                             (0.80, cfg['bayA'] * p['s'] * 0.45), (1, 0)])
            SG.poly(qb, gb)
            for bi in range(3):
                bu0 = 0.12 + bi * 0.30; bu1 = bu0 + 0.20
                qt = [mp(bu0, 0.05), mp(bu1, 0.05), mp(bu1, 1), mp(bu0, 1)]
                gt = grad_alpha(yy, qt[0][1], qt[3][1], [(0, 0), (0.38, 0.075 * p['s']), (1, 0)])
                SG.poly(qt, gt)
            continue
        rows = p.get('rows', 6); cols = p.get('cols', 3)
        inU = p.get('insetU', cfg['insetU']); inV = p.get('insetV', cfg['insetV'])
        for ri in range(rows):
            t0, t1 = sunRow(ri, rows), sunRow(ri + 1, rows)
            gt0 = t0 + (t1 - t0) * inV; gt1 = t1 - (t1 - t0) * inV
            tm = (t0 + t1) * 0.5
            fade = 0.94 - 0.34 * tm
            for j in range(cols):
                u0 = (j + inU) / cols; u1 = (j + 1 - inU) / cols
                a = cfg['cellA'] * p['s'] * fade * (0.86 + 0.28 * rand(i * 13 + ri, j * 29 + 5))
                if tm > 0.80:
                    a *= 1 - ((tm - 0.80) / 0.20) * 0.55
                if narrow:
                    fa = 0.10 * p['s']
                    if a < fa:
                        a = fa
                a = min(a, 0.85)
                qq = [mp(u0, gt0), mp(u1, gt0), mp(u1, gt1), mp(u0, gt1)]
                gq = grad_alpha(yy, qq[0][1], qq[3][1], [(0, a), (1, a * 0.87)])
                LC.poly(qq, gq)

    for p in parts:
        mp = sun_map(poly, p, cfg)
        if p['k'] == 'pil':
            pq = [mp(0, 0), mp(1, 0), mp(1, 1), mp(0, 1)]
            pa = cfg['pillarA'] * p['s']
            gx = np.arange(ART_W)[None, :]
            d = ((pq[1][0] - pq[0][0]) ** 2 + (pq[1][1] - pq[0][1]) ** 2) ** 0.5 or 1
            ta = np.clip(((gx - pq[0][0]) * (pq[1][0] - pq[0][0]) + (0 - pq[0][1]) * 0) / (d * d), 0, 1)[0]
            ga = np.interp(ta, [0, 0.2, 0.5, 0.8, 1], [0, pa * 0.55, pa, pa * 0.55, 0])
            S.poly(pq, np.repeat(ga[None, :], ART_H, 0))
            continue
        if p['k'] != 'lat':
            continue
        rn = p.get('rows', 6); cn = p.get('cols', 3)
        ma = cfg['mullA'] * p['s']
        hu = (cfg['mullU'] / cn) * 0.5
        for sc in range(1, cn):
            uu = sc / cn
            S.poly([mp(uu - hu, 0), mp(uu + hu, 0), mp(uu + hu, 1), mp(uu - hu, 1)], ma)
        for sj in range(1, rn):
            tt = sunRow(sj, rn)
            tp, tn = sunRow(sj - 1, rn), sunRow(sj + 1, rn)
            hv = ((tn - tp) * 0.5) * cfg['mullV'] * 0.5
            S.poly([mp(0, tt - hv), mp(1, tt - hv), mp(1, tt + hv), mp(0, tt + hv)], ma)
        he = (cfg['mullU'] / cn) * 0.85
        for ue in (0, 1):
            S.poly([mp(ue - he, 0), mp(ue + he, 0), mp(ue + he, 1), mp(ue - he, 1)], ma)

    LCa = blur_a(LC.a, cfg['soft'])
    LGa = blur_a(LC.a, cfg['glow'])
    SGa = blur_a(SG.a, 5.5)
    Sa = blur_a(S.a, 0.85)
    return (np.clip(LCa, 0, 1), np.clip(LGa, 0, 1), np.clip(SGa, 0, 1), np.clip(Sa, 0, 1))


def blur_a(a, radius):
    img = Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8), mode='L')
    if radius > 0.05:
        img = img.filter(ImageFilter.GaussianBlur(radius))
    return np.asarray(img, np.float32) / 255.0


def _blur_upscale(a, radius):
    img = Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8), mode='L')
    if img.size != (ART_W, ART_H):
        img = img.resize((ART_W, ART_H), Image.BILINEAR)
    if radius > 0.05:
        img = img.filter(ImageFilter.GaussianBlur(radius))
    return np.asarray(img, np.float32) / 255.0


def render(theme, narrow=False, visible_right=None, out='preview.png'):
    cfg, tone, poly, beams = load_cfg(theme)
    base = base_floor(theme, tone)
    La, Lg, Sa_soft, Sa = draw_lattice(cfg, tone, poly, theme, visible_right=visible_right, narrow=narrow)
    lc = np.array(cfg['light'], np.float32)
    def rgb_of(pref):
        parts = cfg[pref].replace('rgba(', '').replace(')', '').split(',')
        return np.array([float(parts[0]), float(parts[1]), float(parts[2])], np.float32)
    mullc = rgb_of('mull')
    out_img = base.copy()

    def screen_arr(b, c, a):
        s = 255.0 - (255.0 - b) * (255.0 - c) / 255.0
        return b * (1 - a) + s * a

    for ch in range(3):
        out_img[:, :, ch] = screen_arr(out_img[:, :, ch], lc[ch], La)
    ga = La * 0 + Lg * cfg['glowA']
    for ch in range(3):
        out_img[:, :, ch] = screen_arr(out_img[:, :, ch], lc[ch], np.clip(ga, 0, 1))
    for ch in range(3):
        out_img[:, :, ch] = screen_arr(out_img[:, :, ch], lc[ch], Sa_soft)
    for ch in range(3):
        out_img[:, :, ch] = out_img[:, :, ch] * (1 - Sa) + mullc[ch] * Sa
    yy, xx = np.mgrid[0:ART_H, 0:ART_W]
    bt = np.interp(np.arange(ART_W), [p[0] for p in poly], [p[1] for p in poly])
    mask = (yy >= bt[None, :]).astype(np.float32)
    out_img = out_img * mask[:, :, None] + 40 * (1 - mask[:, :, None])
    Image.fromarray(np.clip(out_img, 0, 255).astype(np.uint8)).save(out)
    print('saved', out)


def crop_view(src, out, mode='pc'):
    im = Image.open(src)
    if mode == 'pc':
        s = max(1140 / ART_W, 560 / ART_H)
        w, h = 1140, 560
        ox = (w - ART_W * s) * 0.5
        oy = (h - ART_H * s) * 0.5
    else:
        w, h = 414, 464
        s = max(w / ART_W, h / ART_H)
        ox = (w - ART_W * s) * 0.20
        oy = (h - ART_H * s) * 0.5
    box = (-ox / s, -oy / s, (w - ox) / s, (h - oy) / s)
    im.crop(tuple(int(round(v)) for v in box)).resize((w, h), Image.LANCZOS).save(out)
    print('saved', out)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    theme = args[0] if args else 'anime'
    out = args[1] if len(args) > 1 else 'preview-%s.png' % theme
    narrow = '--narrow' in sys.argv
    render(theme, narrow=narrow, visible_right=962 if narrow else None, out=out)
    crop_view(out, out.replace('.png', '-view.png'), 'mobile' if narrow else 'pc')
