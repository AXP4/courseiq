// v3 could be installed and kept a copy of itself in the browser. This replaces it:
// it deletes that copy, removes itself, and reloads open tabs so they reach courseiq.ca.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) await caches.delete(name)
  await self.registration.unregister()
  for (const tab of await self.clients.matchAll({ type: 'window' })) tab.navigate(tab.url)
})()))
