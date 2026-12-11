import { describe, it, expect } from 'vitest';
import { slidingSessionExpiry } from '#lib/utils/session.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 1);

describe('slidingSessionExpiry', () => {
	it('shortens a session that outlives the preference', () => {
		expect(slidingSessionExpiry(new Date(NOW + 30 * DAY), 1, NOW)).toEqual(new Date(NOW + DAY));
	});

	it('extends a session past half its window', () => {
		expect(slidingSessionExpiry(new Date(NOW + 40 * DAY), 90, NOW)).toEqual(
			new Date(NOW + 90 * DAY)
		);
	});

	it('leaves a session inside its window alone', () => {
		expect(slidingSessionExpiry(new Date(NOW + 5 * DAY), 7, NOW)).toBeNull();
	});
});
