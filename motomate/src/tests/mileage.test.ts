import { describe, it, expect } from 'vitest';
import {
	cleanReadings,
	monthRange,
	monthlyDistance,
	monthlyOdometer,
	shiftMonth
} from '#lib/utils/mileage.js';

describe('monthRange', () => {
	it('spans year boundaries', () => {
		expect(monthRange('2025-11', '2026-02')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
	});
});

describe('monthlyDistance', () => {
	it('spreads a gap across the months it covers', () => {
		const points = cleanReadings([
			{ odometer: 1000, recorded_at: '2026-01-01' },
			{ odometer: 1590, recorded_at: '2026-03-01' }
		]);
		const d = monthlyDistance(points, ['2026-01', '2026-02', '2026-03']);
		expect(d[0]).toBeCloseTo(310);
		expect(d[1]).toBeCloseTo(280);
		expect(d[2]).toBe(0);
	});

	it('uses readings before the range as baseline', () => {
		const points = cleanReadings([
			{ odometer: 500, recorded_at: '2025-12-31' },
			{ odometer: 800, recorded_at: '2026-01-31' }
		]);
		const total = monthlyDistance(points, ['2026-01']).reduce((s, v) => s + v, 0);
		expect(total).toBeCloseTo(300 - 300 / 31);
	});

	it('ignores readings lower than an earlier one', () => {
		const points = cleanReadings([
			{ odometer: 1000, recorded_at: '2026-01-01' },
			{ odometer: 10, recorded_at: '2026-01-15' },
			{ odometer: 1100, recorded_at: '2026-02-01' }
		]);
		expect(monthlyDistance(points, ['2026-01'])[0]).toBeCloseTo(100);
	});
});

describe('monthlyOdometer', () => {
	it('is null before the first reading', () => {
		const points = cleanReadings([{ odometer: 1000, recorded_at: '2026-02-10' }]);
		expect(monthlyOdometer(points, ['2026-01', '2026-02'])).toEqual([null, 1000]);
	});
});

describe('shiftMonth', () => {
	it('crosses year boundaries both ways', () => {
		expect(shiftMonth('2026-01', -1)).toBe('2025-12');
		expect(shiftMonth('2025-12', 1)).toBe('2026-01');
		expect(shiftMonth('2026-12', -24)).toBe('2024-12');
	});
});
