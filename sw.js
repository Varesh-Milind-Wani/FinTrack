self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/FinTrack/#/expenses";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener("push", (event) => {
  const payload = event.data ? event.data.json() : {};
  const title = payload.title || "FinTrack Expense Reminder";
  const body = payload.body || "Don't forget to log today's expenses in FinTrack.";
  const url = payload.url || "/FinTrack/#/expenses";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/FinTrack/favicon.svg",
      badge: "/FinTrack/favicon.svg",
      tag: "fintrack-expense-reminder",
      data: { url },
    }),
  );
});
