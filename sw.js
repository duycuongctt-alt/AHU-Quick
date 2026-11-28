// AHU Quick Select – chạy offline.
// KHÔNG cần sửa file này khi cập nhật: trang luôn lấy index.html / config.json mới từ máy chủ khi có mạng
// (network-first), chỉ dùng bản đã lưu khi mất mạng. Thư viện xuất PDF/Excel và font lưu lại sau lần dùng đầu.
const VERSION = 'ahu-quick-1';
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname.startsWith('/api/') || url.pathname === '/login.html' || url.pathname === '/sw.js') return;   // đăng nhập luôn hỏi máy chủ
    e.respondWith(fetch(req).then(r => {
      if (r.ok && !r.redirected && r.type === 'basic') { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); }
      return r;
    }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error()))));
  } else if (/(^|\.)fonts\.(googleapis|gstatic)\.com$|^cdnjs\.cloudflare\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(n => { if (n.ok || n.type === 'opaque') { const cp = n.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return n; })));
  }
});
