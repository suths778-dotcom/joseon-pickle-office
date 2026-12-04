#!/usr/bin/env python3
"""절(-bow.png) 스프라이트 조립 — 흰 배경 절 그림 → 투명 PNG → 기준 캔버스에 앉힘.

- 절 그림의 인물 높이 / 원본 서 있는 그림의 인물 높이 비율을 그대로 써서
  같은 픽셀 축척을 유지한다(절하면 자연히 낮아진 만큼만 작아진다).
- 캔버스는 서 있는 스프라이트와 같은 크기(높이 440)로 두고 바닥을 맞춰 아래에 붙인다.
- 가로는 발(아래 1.5% 알파) 중심을 서 있는 그림의 발 중심에 맞춘다.
사용: python3 tools/make_bow.py <테마> <인물>
      인물 = sosin | claude | gemini
"""
import sys
import numpy as np
import cv2

HEIGHT = 440


def content_bbox(path, white=False):
    if white:
        bgr = cv2.imread(path, cv2.IMREAD_COLOR)
        mn = bgr.min(axis=2).astype(np.int16)
        mx = bgr.max(axis=2).astype(np.int16)
        fg = ((mn < 235) | ((mx - mn) > 20)).astype(np.uint8)
    else:
        im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
        fg = (im[:, :, 3] > 12).astype(np.uint8)
    ys, xs = np.where(fg > 0)
    return xs.min(), xs.max() + 1, ys.min(), ys.max() + 1


def load_bow_white(path):
    """흰 배경 절 그림 → 투명 BGRA (sprite_cutout 과 같은 방식)."""
    bgr = cv2.imread(path, cv2.IMREAD_COLOR)
    h, w = bgr.shape[:2]
    mn = bgr.min(axis=2)
    mx = bgr.max(axis=2)
    near_white = ((mn >= 238) & ((mx.astype(np.int16) - mn.astype(np.int16)) <= 14)).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(near_white, connectivity=4)
    border = set()
    border.update(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]])))
    for i in range(1, n):
        x, y, ww, hh, area = stats[i]
        if i in border or area < 120:
            continue
        if (y + hh) < h * 0.85:
            continue
        patch = bgr[lab == i]
        if np.percentile(patch.min(axis=1), 5) < 245:
            continue
        border.add(i)
    bg = np.isin(lab, list(border - {0}))
    bg_u8 = cv2.dilate(bg.astype(np.uint8), np.ones((3, 3), np.uint8), 1)
    alpha = (1.0 - bg_u8.astype(np.float32)) * 255.0
    alpha = cv2.GaussianBlur(alpha, (0, 0), 0.7)
    a = (alpha / 255.0)[..., None]
    rgb = bgr[:, :, ::-1].astype(np.float32) / 255.0
    band = (a[..., 0] > 0.02) & (a[..., 0] < 0.995)
    if band.any():
        fg2 = (rgb - (1.0 - a)) / np.maximum(a, 1e-3)
        rgb = np.where(band[..., None], np.clip(fg2, 0.0, 1.0), rgb)
    out = np.dstack([rgb[:, :, ::-1] * 255.0, alpha]).astype(np.uint8)
    out[:, :, 3] = np.where(alpha < 3, 0, out[:, :, 3])
    ys, xs = np.where(out[:, :, 3] > 12)
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def feet_cx(alpha):
    h = alpha.shape[0]
    band = alpha[int(h * 0.985):, :]
    ys, xs = np.where(band > 40)
    if not len(xs):
        band = alpha[int(h * 0.95):, :]
        ys, xs = np.where(band > 40)
    return float(xs.mean())


def main():
    theme, actor = sys.argv[1], sys.argv[2]
    base_path = 'assets/themes/%s/%s.png' % (theme, actor)
    src_path = '../bow-src/%s-%s-src.png' % (theme, actor)
    bow_path = '../bow-src/%s-%s-bow.png' % (theme, actor)
    dst = 'assets/themes/%s/%s-bow.png' % (theme, actor)

    base = cv2.imread(base_path, cv2.IMREAD_UNCHANGED)
    bh, bw = base.shape[:2]
    ba = base[:, :, 3]

    _, _, sy0, sy1 = content_bbox(src_path, white=True)
    white = cv2.imread(bow_path, cv2.IMREAD_COLOR)
    hh, ww = white.shape[:2]
    mn = white.min(axis=2).astype(np.int16)
    mx = white.max(axis=2).astype(np.int16)
    fg = ((mn < 235) | ((mx - mn) > 20)).astype(np.uint8)
    ys, xs = np.where(fg > 0)
    by0, by1 = ys.min(), ys.max() + 1

    ratio = (by1 - by0) / float(sy1 - sy0)
    out_h = int(round(HEIGHT * ratio))
    out_h = max(int(HEIGHT * 0.70), min(HEIGHT, out_h))

    fig = load_bow_white(bow_path)
    scale = out_h / float(fig.shape[0])
    out_w = max(1, int(round(fig.shape[1] * scale)))
    fig = cv2.resize(fig, (out_w, out_h), interpolation=cv2.INTER_AREA)

    canvas = np.zeros((HEIGHT, bw, 4), np.uint8)
    fx = feet_cx(fig[:, :, 3])
    target = feet_cx(ba)
    x = int(round(target - fx))
    x = max(0, min(bw - out_w, x)) if out_w <= bw else 0
    if out_w > bw:
        # 절 그림이 캔버스보다 넓으면 비율을 지켜 캔버스 폭에 맞춘다
        s2 = bw / float(out_w)
        fig = cv2.resize(fig, (bw, max(1, int(round(out_h * s2)))), interpolation=cv2.INTER_AREA)
        out_h, out_w = fig.shape[0], fig.shape[1]
        canvas = np.zeros((HEIGHT, bw, 4), np.uint8)
        fx = feet_cx(fig[:, :, 3])
        target = feet_cx(ba)
        x = int(round(target - fx))
    y = HEIGHT - out_h
    canvas[y:y + out_h, x:x + out_w] = fig
    cv2.imwrite(dst, canvas, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    print('%s/%s-bow.png  %dx%d  (인물 높이 %.0f%%, 발중심 %.1f -> %.1f)'
          % (theme, actor, bw, HEIGHT, ratio * 100, fx, target))


if __name__ == '__main__':
    main()
