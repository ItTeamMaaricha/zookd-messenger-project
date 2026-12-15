self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  const action = event.action || 'OPEN';
  notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      if (action === 'DECLINE') {
        for (const client of clientList) {
          client.postMessage({
            type: 'CALL_NOTIFICATION_ACTION',
            action: 'DECLINE',
            data,
          });
        }
        return;
      }

      let targetClient = clientList.find((c) => c.visibilityState === 'visible') || clientList[0];
      if (targetClient) {
        if ('focus' in targetClient) {
          await targetClient.focus();
        }
        targetClient.postMessage({
          type: 'CALL_NOTIFICATION_ACTION',
          action: action === 'ACCEPT' ? 'ACCEPT' : 'OPEN',
          data,
        });
      } else if (self.clients.openWindow) {
        const opened = await self.clients.openWindow('/');
        if (opened) {
          setTimeout(() => {
            opened.postMessage({
              type: 'CALL_NOTIFICATION_ACTION',
              action: action === 'ACCEPT' ? 'ACCEPT' : 'OPEN',
              data,
            });
          }, 800);
        }
      }
    })
  );
});
