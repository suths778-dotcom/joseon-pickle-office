#!/usr/bin/env python3
"""걷기 프레임의 머리 위치를 한 곳에 맞춰 가로 정렬한다.

시트에서 잘라 낸 w1~w4 는 소매가 넓게 그려진 쪽으로 잘려 머리 중심이
프레임마다 50px 넘게 어긋난다. 그대로 두면 걷는 동안 몸이 좌우로 튄다.
각 프레임의 위쪽 18%(머리·사모) 알파 중심을 캔버스 한가운데에 두고,
모든 프레임을 같은 캔버스 폭으로 저장해 <img> 가 같은 자리에 놓이게 한다.

사용: python3 tools/align_frames.py            (전 테마·전 인물)
      python3 tools/align_frames.py <테마>      (anime|webtoon)
원본은 tmp/themes-orig 에 백업해 둔다(처음 한 번).
"""
import sys
import os
import shutil
import numpy as np
import cv2

MARGIN = 16


def head_cx(alpha):
    h, w = alpha.shape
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


def align_actor(theme, actor):
    d = 'assets/themes/%s' % theme
    base = d + '/king-stand.png' if actor == 'king' else d + '/' + actor + '.png'
    if not os.path.exists(base):
        return
    frames = [base]
    for f in ['w1', 'w2', 'w3', 'w4', 'read']:
        p = d + '/%s-%s.png' % (actor, f)
        if os.path.exists(p):
            frames.append(p)
    imgs = [load(p) for p in frames]
    h = imgs[0].shape[0]
    if any(im.shape[0] != h for im in imgs):
        print('skip (height differs):', theme, actor)
        return
    cx = [head_cx(im[:, :, 3]) for im in imgs]
    # 머리(사모)를 캔버스 한가운데에 두면 프레임이 바뀌어도 몸이 좌우로 튀지 않는다.
    half = max(max(cx), max(im.shape[1] - c for im, c in zip(imgs, cx))) + MARGIN
    width = int(round(half * 2))
    target = width / 2.0
    lefts = [target - c for c in cx]
    for p, im, lx in zip(frames, imgs, lefts):
        out = np.zeros((h, width, 4), np.uint8)
        x = int(round(lx))
        if x < 0 or x + im.shape[1] > width:
            print('  ! clip risk', p, x)
        x = max(0, min(width - im.shape[1], x))
        out[:, x:x + im.shape[1]] = im
        cv2.imwrite(p, out, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    print('%s/%s  headcx %s -> %.1f  width %d' % (
        theme, actor, [round(c, 1) for c in cx], target, width))


def main():
    backup = '../../tmp/themes-orig'
    if not os.path.exists(backup) and os.path.exists('assets/themes'):
        shutil.copytree('assets/themes', backup)
        print('backup ->', backup)
    themes = [sys.argv[1]] if len(sys.argv) > 1 else ['anime', 'webtoon']
    for t in themes:
        for a in ['sosin', 'claude', 'gemini', 'king']:
            align_actor(t, a)


if __name__ == '__main__':
    main()
