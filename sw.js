/* 조선 궁궐 비서실 — 설치형 앱(PWA) 서비스워커
 *
 * 규칙
 *  - 화면(index.html)·코드(app.js)·매니페스트는 언제나 네트워크 우선
 *    → 새로 배포한 버전이 캐시에 가로막히지 않고 곧바로 반영된다.
 *  - 아이콘·이미지 같은 정적 자산만 캐시 우선(오프라인에서도 아이콘은 뜨게).
 *  - Firebase·AI API·폰트 등 바깥 주소는 손대지 않고 그대로 통과시킨다.
 */
const CACHE = 'joseon-office-app1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

/* 네트워크 우선으로 받아야 하는 것: 화면·코드·매니페스트 */
const NETWORK_FIRST = /\.(?:html?|js|mjs|webmanifest|json)$/i;
/* 캐시 우선으로 써도 되는 것: 그림·글꼴 */
const CACHE_FIRST = /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('joseon-office-') && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

/* 같은 파일의 옛 버전(?v=...) 캐시는 지워 캐시가 계속 불어나지 않게 한다 */
async function pruneOldVersions(cache, url) {
  try {
    const keys = await cache.keys();
    await Promise.all(keys.map((key) => {
      const keyUrl = new URL(key.url);
      if (keyUrl.pathname === url.pathname && keyUrl.search !== url.search) {
        return cache.delete(key);
      }
      return null;
    }));
  } catch (err) { /* 정리 실패는 무시 */ }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;   // Firebase·AI API·폰트는 그대로

  const isDocument = request.mode === 'navigate';

  if (isDocument || NETWORK_FIRST.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const fresh = await fetch(request, { cache: 'no-store' });
        if (fresh && fresh.ok && fresh.type === 'basic') {
          cache.put(request, fresh.clone()).catch(() => {});
          pruneOldVersions(cache, url);
        }
        return fresh;
      } catch (err) {
        const hit = await cache.match(request, { ignoreSearch: true });
        if (hit) return hit;
        const shell = await cache.match('./index.html');
        if (shell) return shell;
        throw err;
      }
    })());
    return;
  }

  if (CACHE_FIRST.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      const fresh = await fetch(request);
      if (fresh && fresh.ok && fresh.type === 'basic') {
        cache.put(request, fresh.clone()).catch(() => {});
        pruneOldVersions(cache, url);
      }
      return fresh;
    })());
  }
});
