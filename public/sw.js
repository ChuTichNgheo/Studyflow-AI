// StudyFlow AI — Custom PWA Service Worker (Web Push + Deep-Link Open)

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Giữ passthrough fetch handler nhẹ để đáp ứng điều kiện cài đặt PWA trên Chrome/Edge
self.addEventListener("fetch", () => {});

self.addEventListener("push", (event) => {
  let payload = {
    title: "StudyFlow AI — Nhắc học tập",
    body: "Đã đến giờ bắt đầu phiên tự học của bạn rồi!",
    url: "/",
    tag: "studyflow-reminder",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      renotify: true,
      vibrate: [180, 80, 180],
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.navigate(targetUrl).catch(() => {});
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
