// 시험 주소의 오프라인 기능을 거둔다. 남은 일은 기본 주소의 sw.js가 한다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister()));
