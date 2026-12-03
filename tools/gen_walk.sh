#!/bin/bash
# 걷기 4프레임 시트 생성 — 캐릭터별 설명을 바꿔 같은 프롬프트 틀을 쓴다.
set -e
cd /workspace
FS=work/joseon-pickle-office/assets/frames-src
T=$1     # anime | webtoon
C=$2     # sosin | claude | gemini | king
case "$T-$C" in
  anime-sosin)  SRC=work/joseon-pickle-office/assets/themes/anime/sosin.png;      DESC="a young Korean Joseon-era official in a deep teal-green danryeong robe with a round gold-embroidered crane rank badge on the chest, a black samo hat with two upright wings, a black belt, black leather boots, holding a calligraphy brush" ;;
  anime-claude) SRC=work/joseon-pickle-office/assets/themes/anime/claude.png;     DESC="a Korean Joseon-era official with a short black beard and moustache, a deep purple danryeong robe with a round gold-embroidered crane rank badge on the chest, a black samo hat with two upright wings, black leather boots, holding a folded white paper fan" ;;
  anime-gemini) SRC=work/joseon-pickle-office/assets/themes/anime/gemini.png;     DESC="a young Korean Joseon-era official in a royal blue danryeong robe with a round gold-embroidered crane rank badge on the chest, a black samo hat with two wide upright wings, black leather boots, holding a rolled paper scroll" ;;
  anime-king)   SRC=work/joseon-pickle-office/assets/themes/anime/king-stand.png; DESC="the Joseon king, a man with a short black beard, in a bright red gonryongpo robe with a large round gold dragon emblem embroidered on the chest, a black ikseongwan hat with two upright wings, a gold belt, black leather boots" ;;
  webtoon-sosin)  SRC=work/joseon-pickle-office/assets/themes/webtoon/sosin.png;      DESC="a young Korean Joseon-era official with long black hair tied back, in a dark teal-green danryeong robe with a round gold crane rank badge on the chest, black leather boots, holding a calligraphy brush" ;;
  webtoon-claude) SRC=work/joseon-pickle-office/assets/themes/webtoon/claude.png;     DESC="a Korean Joseon-era official with long dark hair, in a deep purple danryeong robe with a round gold crane rank badge on the chest, black leather boots, holding a folded white paper fan" ;;
  webtoon-gemini) SRC=work/joseon-pickle-office/assets/themes/webtoon/gemini.png;     DESC="a young Korean Joseon-era official with long dark hair, in a royal blue danryeong robe with a round gold crane rank badge on the chest, black leather boots, holding a rolled paper scroll" ;;
  webtoon-king)   SRC=work/joseon-pickle-office/assets/themes/webtoon/king-stand.png; DESC="the Joseon king, a man with a black beard and long black hair tied up, in a deep red gonryongpo robe with a large round gold dragon emblem embroidered on the chest, a black ikseongwan-style hat, a gold belt, black leather boots" ;;
  *) echo "unknown $T-$C"; exit 1 ;;
esac
STYLE="rich painterly Korean webtoon shading, glossy textures, dramatic rim light, high detail"
if [ "$T" = "anime" ]; then STYLE="crisp clean cel-shaded animation style, warm saturated colors"; fi
PROMPT="Draw a walk-cycle sprite sheet of the exact same character as the reference image: $DESC — same face, same hair, same colors, same style ($STYLE). Draw him FOUR times in a single horizontal row with wide empty white gaps between the figures, all four exactly the same height and standing on the same invisible ground line. He is walking in place toward the left of the image, SEEN FROM A 3/4 SIDE ANGLE — we see his right shoulder and the side of his body, his face in profile looking left, robe hem and long sleeves billowing backward. The four phases of one walk cycle from left to right: (1) LEFT CONTACT: left leg reaching far forward with the boot heel down, right leg stretched far behind with the heel lifted, left arm forward, right arm back; (2) PASSING: both boots close under the body, body at its highest; (3) RIGHT CONTACT: right leg reaching far forward with the boot heel down, left leg stretched far behind with the heel lifted, right arm forward, left arm back; (4) PASSING again. The four silhouettes must clearly differ in which boot is in front, like frames of a real walk cycle. Plain pure white background, no shadow, no ground line, no text, no labels, no frames."
images "$PROMPT" --edit "$SRC" --out "$FS/sheet-$T-$C.png"
