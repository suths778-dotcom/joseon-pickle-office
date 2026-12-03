#!/usr/bin/env python3
"""가로 한 줄 걷기 시트 → 낱개 프레임 PNG (흰 배경).

사용: python3 tools/sheet_split.py <sheet.png> <out_prefix> <n>
  n 은 기대하는 칸 수(4). 흰 배경에서 이어진 덩어리(x축 투영)를 찾아 n 칸으로 나눈다.
  각 칸은 내용 경계로 잘라 <out_prefix>-1.png ... <out_prefix>-<n>.png 로 저장(원본 해상도 그대로,
  투명 PNG 변환은 tools/sprite_cutout.py 가 따로 한다).
"""
import sys
import numpy as np
import cv2


def split(src, prefix, expect=4):
    bgr = cv2.imread(src, cv2.IMREAD_COLOR)
    if bgr is None:
        raise SystemExit('open failed: ' + src)
    h, w = bgr.shape[:2]
    mn = bgr.min(axis=2).astype(np.int16)
    mx = bgr.max(axis=2).astype(np.int16)
    fg = ((mn < 244) | ((mx - mn) > 16)).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    col = (fg.sum(axis=0) > max(3, h * 0.004)).astype(np.uint8)
    runs = []
    i = 0
    while i < w:
        if col[i]:
            j = i
            while j < w and col[j]:
                j += 1
            if j - i > w * 0.02:
                runs.append((i, j))
            i = j
        else:
            i += 1
    # 너무 가까운 덩어리는 하나로 합친다(팔·소매가 떨어진 경우)
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] < w * 0.012:
            merged[-1] = (merged[-1][0], r[1])
        else:
            merged.append(r)
    if len(merged) != expect:
        raise SystemExit('expected %d figures, found %d: %s' % (expect, len(merged), merged))
    pad = 6
    for k, (x0, x1) in enumerate(merged, 1):
        sub = bgr[:, max(0, x0 - pad):min(w, x1 + pad)]
        smn = sub.min(axis=2).astype(np.int16)
        smx = sub.max(axis=2).astype(np.int16)
        sfg = ((smn < 244) | ((smx - smn) > 16)).astype(np.uint8)
        ys, xs = np.where(sfg > 0)
        sub = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        dst = '%s-%d.png' % (prefix, k)
        cv2.imwrite(dst, sub)
        print('%s  %dx%d' % (dst, sub.shape[1], sub.shape[0]))


if __name__ == '__main__':
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    split(sys.argv[1], sys.argv[2], int(sys.argv[3]))
