export type NotificationLink = { vehicle_id?: string | null; data?: { url?: string } | null };

export function notificationHref(item: NotificationLink): string | null {
	const url = item.data?.url;
	if (url && /^\/(?![/\\])/.test(url)) return url;
	return item.vehicle_id ? `/vehicles/${item.vehicle_id}` : null;
}
