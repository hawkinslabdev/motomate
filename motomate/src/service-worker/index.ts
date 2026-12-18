import { self as sw } from '$app/service-worker';

sw.addEventListener('install', () => {
	sw.skipWaiting();
});

sw.addEventListener('activate', (event) => {
	async function dropCachesAndClaim() {
		for (const key of await caches.keys()) {
			if (key.startsWith('motomate-')) await caches.delete(key);
		}
		await sw.clients.claim();
	}

	event.waitUntil(dropCachesAndClaim());
});

function safePath(url: unknown): string {
	return typeof url === 'string' && /^\/(?![/\\])/.test(url) ? url : '/';
}

sw.addEventListener('push', (event) => {
	if (!event.data) return;
	const { title, body, url } = event.data.json() as { title: string; body: string; url?: string };
	event.waitUntil(
		sw.registration.showNotification(title, {
			body,
			icon: '/icon-192.png',
			data: { url: safePath(url) }
		})
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const target = new URL(safePath(event.notification.data?.url), sw.location.origin).href;
	async function focusOrOpen() {
		const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
		const open = windows.find((client) => new URL(client.url).origin === sw.location.origin);
		if (!open) return sw.clients.openWindow(target);
		await open.focus();
		// navigate() rejects for clients this worker does not control yet.
		await open.navigate(target).catch(() => sw.clients.openWindow(target));
	}

	event.waitUntil(focusOrOpen());
});
