#!/usr/bin/env python3
"""절(-bow.png) 스프라이트 조립 — 생성 캔버스 규격이 달라도 쓸 수 있게 인물 높이를 직접 지정한다.
사용: python3 tools/make_bow_generic.py <stand-sprite.png> <bow-white.png> <out.png> <target-content-height>
- 절 그림을 target 높이(콘텐츠 기준)로 줄여, 서 있는 스프라이트와 같은 캔버스 높이 440 바닥에 발을 맞춘다.
- 캔버스 폭은 절 그림이 잘리지 않을 만큼 넓히고, 발 중심을 캔버스 중앙에 둔다(CSS object-fit:contain 기준).
"""
import sys
import numpy as np
import cv2
from make_bow import load_bow_white, feet_cx

HEIGHT = 440

def stand_feet_cx(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    a = im[:, :, 3]
    h, w = a.shape
    # 발목~발끝 띠(아래 8%)에서 알파 무게중심 — 발끝 한 점에 끌려가지 않게
    band = a[int(h * 0.92):, :].astype(np.float32)
    ys, xs = np.where(band > 40)
    if not len(xs):
        return w / 2.0
    return float(np.average(xs, weights=band[ys, xs]))

def main():
    stand, bow_src, out, target = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
    fig = load_bow_white(bow_src)
    fh, fw = fig.shape[:2]
    scale = target / float(fh)
    out_w = max(1, int(round(fw * scale)))
    fig = cv2.resize(fig, (out_w, target), interpolation=cv2.INTER_AREA)
    fx = feet_cx(fig[:, :, 3])
    half = int(max(out_w - fx, fx)) + 4
    cw = max(out_w + 8, int(round(half * 2)))
    canvas = np.zeros((HEIGHT, cw, 4), np.uint8)
    x = int(round(cw / 2.0 - fx))
    y = HEIGHT - target
    canvas[y:y + target, x:x + out_w] = fig
    cv2.imwrite(out, canvas, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    print('%s  %dx%d  content %d  canvas-center feet' % (out, cw, HEIGHT, target))

if __name__ == '__main__':
    main()
