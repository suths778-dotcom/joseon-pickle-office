/* --- 현수 전하 · 어좌에 앉은 모습 --- */
function kingSeatedSvg() {
  var id = artId('ks');
  return svgOpen(100, 132) +
    '<defs>' +
      '<linearGradient id="' + id + 'robe" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#d94b36"/><stop offset=".45" stop-color="#b02d22"/><stop offset="1" stop-color="#7d1a13"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'skin" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffe9d3"/><stop offset="1" stop-color="#f7d2ad"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'hat" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#5a5a68"/><stop offset="1" stop-color="#161620"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + id + 'gold" cx=".35" cy=".3" r=".8">' +
        '<stop offset="0" stop-color="#ffeaa8"/><stop offset="1" stop-color="#c28f16"/>' +
      '</radialGradient>' +
    '</defs>' +
    '<g class="body-grp">' +
      /* 의자에 앉은 몸통 둥근 그림자 */
      '<ellipse cx="50" cy="110" rx="26" ry="5" fill="rgba(60,20,6,.28)"/>' +
      /* 늘어뜨린 다리 */
      '<rect x="37" y="100" width="11" height="20" rx="5" fill="#4a2013"/>' +
      '<rect x="52" y="100" width="11" height="20" rx="5" fill="#4a2013"/>' +
      '<ellipse cx="40" cy="123" rx="8.4" ry="4.4" fill="#2b1a0c"/>' +
      '<ellipse cx="60" cy="123" rx="8.4" ry="4.4" fill="#2b1a0c"/>' +
      /* 곤룡포 */
      '<path d="M50 54 C 63 54 71 63 72 78 L 74 96 L 26 96 C 27 63 35 54 50 54 Z" fill="url(#' + id + 'robe)" stroke="rgba(105,25,15,.45)" stroke-width="1.4"/>' +
      /* 무릎 (옷자락) */
      '<path d="M24 88 Q 50 84 76 88 L 79 105 Q 50 113 21 105 Z" fill="url(#' + id + 'robe)" stroke="rgba(105,25,15,.45)" stroke-width="1.2"/>' +
      '<path d="M21.6 103 Q 50 111 78.4 103 L 79 108 Q 50 116 21 108 Z" fill="#c9a227" opacity=".92"/>' +
      '<path d="M50 62 V 96" stroke="#8d1f17" stroke-width="2" opacity=".75"/>' +
      /* 동정 */
      '<path d="M40 55 Q50 66 60 55 L 64 60 Q50 74 36 60 Z" fill="#fdf6e6"/>' +
      '<path d="M40 55 Q50 66 60 55" fill="none" stroke="#e3cfa8" stroke-width="1.1"/>' +
      /* 가슴 용보 */
      '<circle cx="50" cy="80" r="9.6" fill="url(#' + id + 'gold)"/>' +
      '<circle cx="50" cy="80" r="9.6" fill="none" stroke="#8d1f17" stroke-width="1" opacity=".4"/>' +
      '<path d="M44.6 82 q2.8 -5.6 5.6 -1.8 q2.8 3.8 5.6 -1" fill="none" stroke="#8d1f17" stroke-width="1.3" stroke-linecap="round"/>' +
      /* 팔 (쉬는 자세) */
      '<g class="arm-rest">' +
        '<path d="M26 68 q-8 8 -6 18" fill="none" stroke="#a8281e" stroke-width="11" stroke-linecap="round"/>' +
        '<path d="M74 68 q8 8 6 18" fill="none" stroke="#a8281e" stroke-width="11" stroke-linecap="round"/>' +
        '<ellipse cx="27" cy="93" rx="5.6" ry="4.6" fill="url(#' + id + 'skin)"/>' +
        '<ellipse cx="73" cy="93" rx="5.6" ry="4.6" fill="url(#' + id + 'skin)"/>' +
      '</g>' +
      /* 팔 (지시 자세) */
      '<g class="arm-point">' +
        '<path d="M74 68 q10 -8 14 -20" fill="none" stroke="#a8281e" stroke-width="11" stroke-linecap="round"/>' +
        '<circle cx="89" cy="44" r="5.6" fill="url(#' + id + 'skin)"/>' +
        '<path d="M92 41 L 98 35" stroke="#f9d9b9" stroke-width="3.6" stroke-linecap="round"/>' +
        '<g class="point-fx">' +
          '<circle cx="98" cy="33" r="8" fill="none" stroke="#f2c94c" stroke-width="1.8" opacity=".9"/>' +
          '<path d="M92 26 l 2 -6 M99 44 l 6 2 M88 30 l -5 -2" stroke="#f2c94c" stroke-width="2" stroke-linecap="round"/>' +
        '</g>' +
      '</g>' +
      /* 머리 */
      '<circle cx="50" cy="38" r="30" fill="url(#' + id + 'skin)"/>' +
      '<ellipse cx="20.4" cy="40" rx="4.4" ry="5.4" fill="#f9d9b9"/>' +
      '<ellipse cx="79.6" cy="40" rx="4.4" ry="5.4" fill="#f9d9b9"/>' +
      '<path d="M22 28 Q26 13 50 12 Q74 13 78 28 Q66 19 50 21 Q34 19 22 28 Z" fill="#3a2517"/>' +
      '<g>' +
        '<path d="M30 19 Q30 1 50 0 Q70 1 70 19 Z" fill="url(#' + id + 'hat)"/>' +
        '<rect x="27" y="16" width="46" height="6" rx="3" fill="#12121a"/>' +
        '<path d="M27 19 H 14" stroke="#12121a" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M73 19 H 86" stroke="#12121a" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M32 9 Q50 1 68 9" fill="none" stroke="#c9a227" stroke-width="1.3" opacity=".85"/>' +
        '<circle cx="50" cy="6" r="2.2" fill="#c9a227"/>' +
      '</g>' +
      '<g class="eyes">' +
        '<ellipse cx="38.5" cy="40" rx="9.4" ry="10.8" fill="#fffdf8"/>' +
        '<ellipse cx="61.5" cy="40" rx="9.4" ry="10.8" fill="#fffdf8"/>' +
        '<circle cx="39.4" cy="41.4" r="6.4" fill="#2b2b3e"/>' +
        '<circle cx="62.4" cy="41.4" r="6.4" fill="#2b2b3e"/>' +
        '<circle cx="36.8" cy="38" r="2.7" fill="#fff"/>' +
        '<circle cx="59.8" cy="38" r="2.7" fill="#fff"/>' +
        '<circle cx="41.8" cy="44.6" r="1.35" fill="#d8ecff"/>' +
        '<circle cx="64.8" cy="44.6" r="1.35" fill="#d8ecff"/>' +
      '</g>' +
      '<ellipse cx="24.6" cy="52" rx="6.6" ry="4" fill="#f28b78" opacity=".55"/>' +
      '<ellipse cx="75.4" cy="52" rx="6.6" ry="4" fill="#f28b78" opacity=".55"/>' +
      '<path d="M48.8 46.4 q1.6 1.4 -1.2 1.8" fill="none" stroke="#e2ab88" stroke-width="1.2" stroke-linecap="round"/>' +
      '<path d="M45.6 54 q2.2 2.7 4.4 0 q2.2 2.7 4.4 0" fill="none" stroke="#a8543c" stroke-width="1.7" stroke-linecap="round"/>' +
    '</g>' +
    '<g class="work-tool">' + sparkArt(78, 22, 4.4) + sparkArt(22, 18, 3.2) + '</g>' +
    '</svg>';
}
