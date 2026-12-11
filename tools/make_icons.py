#!/usr/bin/env python3
"""궁궐 비서실 PWA 아이콘 생성 — 진홍(#8f1d24) 옻칠 바탕 + 금빛(#e7c270) 전각 엠블럼.

    python3 tools/make_icons.py

만들어지는 파일 (모두 icons/):
    icon-192.png  icon-512.png                     purpose "any"      — 홈 화면 아이콘
    icon-maskable-192.png  icon-maskable-512.png   purpose "maskable" — 안드로이드 적응형(안전 영역 안쪽)

4배 슈퍼샘플링으로 그린 뒤 LANCZOS 로 줄여 192px 에서도 선이 살아 있게 한다.
주의: RGBA 레이어에 반투명 색을 칠하면 '섞기'가 아니라 알파를 덮어쓰므로,
      이미 그린 금빛 위의 선은 반드시 불투명 색으로 칠한다.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RED = (143, 29, 36)        # #8f1d24 진홍 옻칠
RED_HI = (178, 45, 53)
RED_LO = (84, 15, 20)
GOLD = (231, 194, 112)     # #e7c270
GOLD_GROOVE = (211, 170, 96)
GOLD_DK = (182, 142, 64)
GOLD_HI = (248, 226, 176)

SS = 4                      # supersampling
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"

Y_SHIFT = 0.024             # 엠블럼 세로 중심을 0.5 에 맞추는 보정

# 아래 지붕(넓은 처마) — 위 지붕보다 크게 내민다
LOW = dict(rl=0.300, rr=0.700, ry=0.334, tl=0.126, tr=0.874, ty=0.404, dip=0.078)
# 위 지붕 — 용마루
TOP = dict(rl=0.410, rr=0.590, ry=0.228, tl=0.240, tr=0.760, ty=0.320, dip=0.034)


def background(n: int) -> Image.Image:
    """진홍 옻칠 바탕 — 왼쪽 위에 은은한 광택, 아래로 갈수록 짙어지는 결."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / max(n - 1, 1)
    dx, dy = x - 0.32, y - 0.14
    r = np.sqrt(dx * dx + (dy * 1.12) ** 2) / 1.02
    t = np.clip(r, 0.0, 1.0)[..., None]

    hi = np.array(RED_HI, np.float32)
    mid = np.array(RED, np.float32)
    lo = np.array(RED_LO, np.float32)

    a = np.clip(t / 0.54, 0.0, 1.0)
    col = hi * (1 - a) + mid * a
    b = np.clip((t - 0.54) / 0.46, 0.0, 1.0)
    col = col * (1 - b) + lo * b
    return Image.fromarray(col.astype(np.uint8), "RGB")


def eave_y(x: float, cfg) -> float:
    """앙곡 처마 — 가운데는 내려앉고, 끝으로 갈수록 급히 들려 올라간다."""
    k = min(abs(x - 0.5) / ((cfg["tr"] - cfg["tl"]) / 2), 1.0)
    return cfg["ty"] + cfg["dip"] * (1 - k) ** 1.35


def roof_shape(cfg):
    def slope(x0, y0, x1, y1, n=70):
        out = []
        for i in range(1, n + 1):
            t = i / n
            out.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * (1 - (1 - t) ** 1.9)))
        return out

    eave = [(float(x), eave_y(float(x), cfg)) for x in np.linspace(cfg["tr"], cfg["tl"], 170)]
    right = slope(cfg["rr"], cfg["ry"], cfg["tr"], eave_y(cfg["tr"], cfg))
    left = slope(cfg["rl"], cfg["ry"], cfg["tl"], eave_y(cfg["tl"], cfg))
    pts = [(cfg["rl"], cfg["ry"]), (cfg["rr"], cfg["ry"])] + right + eave + list(reversed(left))[1:]
    return pts, eave


def draw_roof(layer, n, scale, cfg, grooves, ridge_cap):
    d = ImageDraw.Draw(layer)

    def P(u, v):
        return ((0.5 + (u - 0.5) * scale) * n, (0.5 + (v - 0.5 + Y_SHIFT) * scale) * n)

    def line(pts, fill, width):
        d.line([P(u, v) for u, v in pts], fill=fill,
               width=max(1, int(round(width * n * scale))), joint="curve")

    gold = GOLD + (255,)
    groove = GOLD_GROOVE + (255,)
    dark = GOLD_DK + (255,)

    pts, eave = roof_shape(cfg)

    # 지붕 면: 아래로 갈수록 짙어지는 결 (평면 금색 덩어리로 보이지 않게)
    mask = Image.new("L", (n, n), 0)
    ImageDraw.Draw(mask).polygon([P(u, v) for u, v in pts], fill=255)
    y_a = (0.5 + (cfg["ry"] - 0.5 + Y_SHIFT) * scale) * n
    y_b = (0.5 + (eave_y(0.5, cfg) - 0.5 + Y_SHIFT) * scale) * n
    grad = Image.new("RGB", (n, n), GOLD)
    gd = ImageDraw.Draw(grad)
    steps = 120
    for i in range(steps + 1):
        t = i / steps
        y = y_a + (y_b - y_a) * t
        c = tuple(int(GOLD_HI[j] + (GOLD_GROOVE[j] - GOLD_HI[j]) * min(t * 1.6, 1.0)) for j in range(3))
        gd.rectangle([0, y, n, y + (y_b - y_a) / steps + 1], fill=c)
    layer.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(layer)

    # 기와 골 — 지붕 위쪽에서 처마로 퍼진다
    for i in range(1, grooves + 1):
        u = cfg["rl"] + (cfg["rr"] - cfg["rl"]) * i / (grooves + 1)
        end_x = u + (u - 0.5) * (1.20 if ridge_cap else 2.0)
        end_y = eave_y(end_x, cfg)
        seg = []
        for j in range(24):
            t = j / 23
            x = u + (end_x - u) * t
            seg.append((x, cfg["ry"] + (end_y - cfg["ry"]) * (1 - (1 - t) ** 1.9)))
        line(seg, groove, 0.0060)

    # 지붕 윤곽 — 어두운 금빛 테로 형태를 잡아 준다
    line(pts + [pts[0]], GOLD_DK + (255,), 0.0075)

    # 처마 두께: 처마 곡선을 아래로 내린 띠
    band = [(u, v) for u, v in eave] + [(u, v + 0.020) for u, v in reversed(eave)]
    d.polygon([P(u, v) for u, v in band], fill=dark)
    line([(u, v + 0.001) for u, v in eave[::3]], GOLD_HI + (255,), 0.0030)

    if ridge_cap:
        rl, rr, ry = cfg["rl"], cfg["rr"], cfg["ry"]
        d.rectangle([P(rl - 0.014, ry - 0.017), P(rr + 0.014, ry + 0.011)], fill=gold)
        for side in (-1, 1):
            x = rl - 0.006 if side < 0 else rr + 0.006
            d.polygon([P(x - 0.004, ry + 0.006), P(x + side * 0.002, ry - 0.030),
                       P(x + side * 0.013, ry - 0.024), P(x + side * 0.010, ry + 0.006)], fill=gold)


def emblem_layer(n: int, scale: float) -> Image.Image:
    """금빛 전각 엠블럼을 RGBA 레이어에 그린다."""
    layer = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    gold = GOLD + (255,)
    dark = GOLD_DK + (255,)

    def P(u, v):
        return ((0.5 + (u - 0.5) * scale) * n, (0.5 + (v - 0.5 + Y_SHIFT) * scale) * n)

    def rect(x0, y0, x1, y1, fill):
        d.rectangle([P(x0, y0), P(x1, y1)], fill=fill)

    # --- 겹지붕: 아래(넓은 처마)부터 그리고 위 지붕을 덮는다
    draw_roof(layer, n, scale, LOW, grooves=7, ridge_cap=False)
    draw_roof(layer, n, scale, TOP, grooves=5, ridge_cap=True)

    # --- 전각 몸체: 창방 · 기둥 · 문
    rect(0.244, 0.494, 0.756, 0.520, gold)                       # 창방(들보)
    for x0, x1 in ((0.244, 0.292), (0.368, 0.398), (0.602, 0.632), (0.708, 0.756)):
        rect(x0, 0.520, x1, 0.700, gold)                         # 기둥
    rect(0.292, 0.676, 0.708, 0.700, gold)                       # 문지방
    rect(0.228, 0.700, 0.772, 0.730, gold)                       # 월대 윗단
    rect(0.196, 0.730, 0.804, 0.756, dark)                       # 월대 아랫단

    # 문 안쪽 그늘 — 바탕 위에 놓이므로 알파 섞기가 정상 동작한다
    d.rectangle([P(0.292, 0.522), P(0.368, 0.676)], fill=(58, 10, 14, 105))
    d.rectangle([P(0.632, 0.522), P(0.708, 0.676)], fill=(58, 10, 14, 105))
    d.rectangle([P(0.398, 0.522), P(0.602, 0.676)], fill=(58, 10, 14, 78))

    # --- 테두리 고리: 옻칠 칠기 테
    cx, cy = 0.5 * n, 0.5 * n
    r_out = 0.436 * scale * n
    w_out = max(2, int(round(0.017 * scale * n)))
    d.ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], outline=gold, width=w_out)
    r_in = 0.400 * scale * n
    d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in],
              outline=dark, width=max(1, int(round(0.006 * scale * n))))
    d.arc([cx - r_out, cy - r_out, cx + r_out, cy + r_out], start=198, end=272,
          fill=GOLD_HI + (255,), width=w_out)

    return layer


def make_icon(size: int, scale: float) -> Image.Image:
    n = size * SS
    img = background(n).convert("RGBA")

    glow = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gr = 0.30 * scale * n
    gd.ellipse([n / 2 - gr, n / 2 - gr * 0.86, n / 2 + gr, n / 2 + gr * 0.86], fill=GOLD + (40,))
    glow = glow.filter(ImageFilter.GaussianBlur(n * 0.06))
    img = Image.alpha_composite(img, glow)

    img = Image.alpha_composite(img, emblem_layer(n, scale))
    return img.convert("RGB").resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("icon-192.png", 192, 1.0),
        ("icon-512.png", 512, 1.0),
        ("icon-maskable-192.png", 192, 0.76),
        ("icon-maskable-512.png", 512, 0.76),
    ]
    for name, size, scale in jobs:
        path = OUT / name
        make_icon(size, scale).save(path, "PNG", optimize=True)
        print(f"{path.relative_to(ROOT)}  {size}x{size}  {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
