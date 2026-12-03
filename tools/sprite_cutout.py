#!/usr/bin/env python3
"""흰 배경 웹툰 캐릭터 시트 → 투명 PNG 스프라이트.

- 바깥 테두리에서 연결된 흰 배경만 투명화 (학 흉배·눈 흰자·두루마리 같은 내부 흰색은 보존)
- 경계 1px 디프린지(흰 테두리 번짐 제거) + 알파 페더링
- 내용 경계로 크롭 후 높이 height 로 리사이즈
사용: python3 tools/sprite_cutout.py <src.png> <dst.png> [height]
"""
import sys
import numpy as np
import cv2

WHITE_MIN = 238      # 배경으로 볼 최소 채널값
SAT_MAX = 14         # 배경으로 볼 최대 채널 편차
ERODE_BG = 1         # 배경 마스크 팽창(피사체 깎기) px
FEATHER_SIGMA = 0.7
HEIGHT = 440


def cutout(src, dst, height=HEIGHT):
    bgr = cv2.imread(src, cv2.IMREAD_COLOR)
    if bgr is None:
        raise SystemExit('open failed: ' + src)
    h, w = bgr.shape[:2]
    mn = bgr.min(axis=2)
    mx = bgr.max(axis=2)
    near_white = ((mn >= WHITE_MIN) & ((mx.astype(np.int16) - mn.astype(np.int16)) <= SAT_MAX)).astype(np.uint8)

    n, lab, stats, _ = cv2.connectedComponentsWithStats(near_white, connectivity=4)
    border = set()
    border.update(np.unique(np.concatenate([lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]])))
    # 다리 사이·발목 사이처럼 그림에 둘러싸여 끊긴 흰 바닥 틈도 배경으로 본다.
    # (그림 아래쪽 15% 안에서 끝나는, 거의 순백인 구멍만 — 흰 깃·부채·두루마리는 위쪽이라 살아남는다)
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
    # 테두리에 닿은 흰 덩어리 = 배경. 가장 큰 덩어리만 쓴다.
    if not bg.any():
        raise SystemExit('no background found: ' + src)

    bg_u8 = bg.astype(np.uint8)
    if ERODE_BG > 0:
        k = np.ones((ERODE_BG * 2 + 1, ERODE_BG * 2 + 1), np.uint8)
        bg_u8 = cv2.dilate(bg_u8, k, iterations=1)

    alpha = (1.0 - bg_u8.astype(np.float32)) * 255.0
    alpha = cv2.GaussianBlur(alpha, (0, 0), FEATHER_SIGMA)

    a = (alpha / 255.0)[..., None]
    rgb = bgr[:, :, ::-1].astype(np.float32) / 255.0
    band = (a[..., 0] > 0.02) & (a[..., 0] < 0.995)
    if band.any():
        fg = (rgb - (1.0 - a)) / np.maximum(a, 1e-3)
        rgb = np.where(band[..., None], np.clip(fg, 0.0, 1.0), rgb)

    out = np.dstack([rgb[:, :, ::-1] * 255.0, alpha]).astype(np.uint8)  # BGRA
    out[:, :, 3] = np.where(alpha < 3, 0, out[:, :, 3])

    ys, xs = np.where(out[:, :, 3] > 12)
    if len(xs) == 0:
        raise SystemExit('empty subject: ' + src)
    x0, x1 = xs.min(), xs.max() + 1
    y0, y1 = ys.min(), ys.max() + 1
    out = out[y0:y1, x0:x1]

    oh, ow = out.shape[:2]
    scale = height / float(oh)
    nw = max(1, int(round(ow * scale)))
    out = cv2.resize(out, (nw, height), interpolation=cv2.INTER_AREA)
    cv2.imwrite(dst, out, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    print('%s -> %s  %dx%d (src crop %dx%d)  %.0fKB' % (
        src.split('/')[-1], dst.split('/')[-1], nw, height, ow, oh,
        len(open(dst, 'rb').read()) / 1024.0))


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    hgt = int(sys.argv[3]) if len(sys.argv) > 3 else HEIGHT
    cutout(sys.argv[1], sys.argv[2], hgt)
