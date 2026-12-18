import { describe, expect, it } from 'vitest';
import { notificationHref } from '#lib/utils/notification.js';

describe('notificationHref', () => {
	it('returns the stored path', () => {
		expect(notificationHref({ data: { url: '/vehicles/v1/maintenance#tracker-t1' } })).toBe(
			'/vehicles/v1/maintenance#tracker-t1'
		);
	});
	it('rejects external and protocol-relative URLs', () => {
		expect(notificationHref({ data: { url: 'https://evil.test' }, vehicle_id: 'v1' })).toBe(
			'/vehicles/v1'
		);
		expect(notificationHref({ data: { url: '//evil.test' } })).toBeNull();
		expect(notificationHref({ data: { url: '/\\evil.test' } })).toBeNull();
	});
	it('falls back to the vehicle, then null', () => {
		expect(notificationHref({ vehicle_id: 'v1' })).toBe('/vehicles/v1');
		expect(notificationHref({ data: null })).toBeNull();
	});
});
