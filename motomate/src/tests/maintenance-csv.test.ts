import { describe, it, expect } from 'vitest';
import type { ServiceLog } from '#lib/db/schema.js';
import { buildMaintenanceCsv, csvCell, selectReportEntries } from '#lib/server/maintenance-csv.js';

const log = (over: Partial<ServiceLog>) =>
	({
		tracker_id: null,
		serviced_tracker_ids: [],
		performed_at: '2026-04-01',
		odometer_at_service: 1000,
		cost_cents: null,
		currency: 'EUR',
		notes: null,
		remark: null,
		...over
	}) as ServiceLog;

describe('csvCell', () => {
	it('quotes separators and doubles quotes', () => {
		expect(csvCell('a, "b"')).toBe('"a, ""b"""');
	});

	it('neutralises formula prefixes in text', () => {
		expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
		expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
	});

	it('leaves negative numbers as numbers', () => {
		expect(csvCell(-12.5)).toBe('-12.5');
	});
});

describe('selectReportEntries', () => {
	it('keeps logs inside the period with at least one included tracker', () => {
		const logs = [
			log({ performed_at: '2026-03-31', tracker_id: 'a' }),
			log({ performed_at: '2026-04-10', tracker_id: 'a' }),
			log({ performed_at: '2026-04-11', tracker_id: 'b', serviced_tracker_ids: ['a'] }),
			log({ performed_at: '2026-04-12', tracker_id: 'b' })
		];
		const { serviceLogs } = selectReportEntries({
			serviceLogs: logs,
			excludedTrackerIds: ['b'],
			dateFrom: '2026-04-01',
			dateTo: '2026-04-30'
		});
		expect(serviceLogs.map((l) => l.performed_at)).toEqual(['2026-04-10', '2026-04-11']);
	});
});

describe('buildMaintenanceCsv', () => {
	it('writes a header and one row per entry, oldest first', async () => {
		const csv = await buildMaintenanceCsv({
			serviceLogs: [
				log({ performed_at: '2026-05-01', tracker_id: 'a', cost_cents: 4550, notes: 'Oil' }),
				log({ performed_at: '2026-04-01', tracker_id: 'a' })
			],
			trackerNames: new Map([['a', 'Oil change']]),
			odometerUnit: 'km',
			locale: 'en'
		});
		const lines = csv.replace('\uFEFF', '').trim().split('\r\n');
		expect(lines[0]).toBe('Date,Type,Item,Odometer,Unit,Amount,Currency,Notes');
		expect(lines[1]).toBe('2026-04-01,Service,Oil change,1000,km,,,');
		expect(lines[2]).toBe('2026-05-01,Service,Oil change,1000,km,45.5,EUR,Oil');
	});
});
