/* =====================================================================
   어전 공기 중 빛입자 (코드 전용 · 아주 은은하게)
   - 배경 그림(room.jpg / room-seated.jpg)이 이미 진짜 원목 마루와 창살 햇살을
     그려 넣었으므로, 마루를 덮어씌우던 Canvas 판화는 걷어냈다.
   - 여기서는 오른쪽 창가에서 떠도는 빛입자(먼지)만 만든다.
     바닥에 얹는 것은 없음 → 마루 위아래 경계선·이질감 0.
   - prefers-reduced-motion 이면 CSS(@media)가 .sun-dust 를 숨긴다.
   ===================================================================== */
(function () {
  'use strict';

  var dust = null;

  function makeDust() {
    if (!dust || dust.getAttribute('data-built') === '1') return;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 18; i++) {
      var sp = document.createElement('i');
      var size = (1.4 + Math.random() * 2.2).toFixed(1);
      sp.style.left = (42 + Math.random() * 56).toFixed(1) + '%';
      sp.style.top = (10 + Math.random() * 68).toFixed(1) + '%';
      sp.style.width = size + 'px';
      sp.style.height = size + 'px';
      sp.style.animationDuration = (10 + Math.random() * 9).toFixed(1) + 's';
      sp.style.animationDelay = (-Math.random() * 12).toFixed(1) + 's';
      sp.style.opacity = '0';
      frag.appendChild(sp);
    }
    dust.appendChild(frag);
    dust.setAttribute('data-built', '1');
  }

  function boot() {
    dust = document.getElementById('sunDust');
    if (dust) makeDust();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
