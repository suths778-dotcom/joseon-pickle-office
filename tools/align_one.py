#!/usr/bin/env python3
"""한 인물의 스프라이트(b·w1~w4·read)를 같은 캔버스 폭으로 맞춘다 (align_frames.py 의 한 인물판).

머리(위쪽 18%) 알파 중심을 캔버스 한가운데에 두어, 걷는 동안 몸이 좌우로 튀지 않게 한다.
사용: python3 tools/align_one.py <인물> [테마]
"""
import os
import sys
import numpy as np
import cv2

MARGIN = 16


def head_cx(alpha):
    h = alpha.shape[0]
    top = alpha[:max(6, int(h * 0.18)), :]
    ys, xs = np.where(top > 40)
    if not len(xs):
        ys, xs = np.where(alpha > 40)
    return (xs.min() + xs.max()) / 2.0


def load(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im is None:
        raise SystemExit('open failed: ' + path)
    if im.shape[2] == 3:
        im = cv2.cvtColor(im, cv2.COLOR_BGR2BGRA)
    return im


def main():
    actor = sys.argv[1]
    theme = sys.argv[2] if len(sys.argv) > 2 else 'anime'
    d = 'assets/themes/%s' % theme
    frames = [d + '/' + actor + '.png']
    for f in ['w1', 'w2', 'w3', 'w4', 'read']:
        p = d + '/%s-%s.png' % (actor, f)
        if os.path.exists(p):
            frames.append(p)
    imgs = [load(p) for p in frames]
    h = imgs[0].shape[0]
    if any(im.shape[0] != h for im in imgs):
        raise SystemExit('height differs')
    cx = [head_cx(im[:, :, 3]) for im in imgs]
    half = max(max(cx), max(im.shape[1] - c for im, c in zip(imgs, cx))) + MARGIN
    width = int(round(half * 2))
    target = width / 2.0
    for p, im, c in zip(frames, imgs, cx):
        out = np.zeros((h, width, 4), np.uint8)
        x = int(round(target - c))
        if x < 0 or x + im.shape[1] > width:
            print('  ! clip risk', p, x)
        x = max(0, min(width - im.shape[1], x))
        out[:, x:x + im.shape[1]] = im
        cv2.imwrite(p, out, [cv2.IMWRITE_PNG_COMPRESSION, 9])
        print('%s  headcx %.1f -> %.1f  width %d' % (p.split('/')[-1], c, target, width))


if __name__ == '__main__':
    main()
