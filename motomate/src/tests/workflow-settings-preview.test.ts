import { vi, describe, expect, it, afterEach, afterAll } from 'vitest';

vi.mock('#lib/db/index.js', async () => {
	const { default: Database } = await import('better-sqlite3');
	const { drizzle } = await import('drizzle-orm/better-sqlite3');
	const { migrate } = await import('drizzle-orm/better-sqlite3/migrator');
	const schema = await import('#lib/db/schema.js');
	const sqlite = new Database(':memory:');
	sqlite.pragma('foreign_keys = ON');
	const db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: 'drizzle' });
	return { db, sqlite };
});
vi.mock('$app/env/private', () => new Proxy({ AUTH_SECRET: 'x'.repeat(32) }, { has: () => true }));

import { eq } from 'drizzle-orm';
import { db, sqlite } from '#lib/db/index.js';
import { users, vehicles, workflow_rules, documents } from '#lib/db/schema.js';
import type { RuleTrigger } from '#lib/db/schema.js';
import { nextCalendarOccurrence } from '#lib/workflow/preview-core.js';
import { computeNextFireInfo } from '#lib/workflow/preview.js';
import { runWorkflowChecks } from '#lib/workflow/engine.js';
import { getVehiclesByUser } from '#lib/db/repositories/vehicles.js';

afterEach(() => vi.useRealTimers());
afterAll(() => sqlite.close());

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('nextCalendarOccurrence', () => {
	it('returns today when the date is today', () => {
		expect(nextCalendarOccurrence(4, 21, day('2026-04-21'))?.toISOString()).toBe(
			'2026-04-21T00:00:00.000Z'
		);
	});

	it('advances to next year when the date is past', () => {
		expect(nextCalendarOccurrence(4, 21, day('2026-04-22'))?.toISOString()).toBe(
			'2027-04-21T00:00:00.000Z'
		);
	});

	it('returns the next leap year for 29 February', () => {
		expect(nextCalendarOccurrence(2, 29, day('2026-03-01'))?.toISOString()).toBe(
			'2028-02-29T00:00:00.000Z'
		);
	});

	it('returns null for a date that never occurs', () => {
		expect(nextCalendarOccurrence(2, 30, day('2026-01-01'))).toBeNull();
	});
});

async function seed(user: string, timezone: string, trigger: RuleTrigger) {
	await db.insert(users).values({ id: user, email: `${user}@example.com`, timezone });
	await db.insert(vehicles).values({
		id: `${user}_v`,
		user_id: user,
		name: 'Bike',
		make: 'Honda',
		model: 'CB',
		year: 2020,
		created_at: '2020-01-01T00:00:00Z'
	});
	await db.insert(workflow_rules).values({
		id: `${user}_r`,
		user_id: user,
		name: 'rule',
		trigger,
		actions: { title: 'T', body: 'B' },
		enabled: true
	});
}

async function preview(user: string, timezone: string) {
	const rule = await db.query.workflow_rules.findFirst({
		where: eq(workflow_rules.id, `${user}_r`)
	});
	return computeNextFireInfo(rule!, await getVehiclesByUser(user), new Map(), timezone);
}

describe('preview matches the engine', () => {
	it('shows a calendar rule as ready on the local date, then in cooldown after it fires', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-10T13:00:00Z') });
		await seed('p_nz', 'Pacific/Auckland', { type: 'calendar_date', month: 6, day: 11 });

		expect(await preview('p_nz', 'Pacific/Auckland')).toEqual({ kind: 'ready' });
		expect(await preview('p_nz', 'Europe/Amsterdam')).toEqual({
			kind: 'date',
			fireAt: '2026-06-11T00:00:00.000Z'
		});

		await runWorkflowChecks('p_nz');
		expect(await preview('p_nz', 'Pacific/Auckland')).toMatchObject({ kind: 'cooldown' });
	});

	it('uses the odometer cooldown length for a stale vehicle', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-10T12:00:00Z') });
		await seed('p_odo', 'UTC', { type: 'no_odometer_update', days: 7 });

		expect(await preview('p_odo', 'UTC')).toEqual({ kind: 'ready' });
		await runWorkflowChecks('p_odo');
		expect(await preview('p_odo', 'UTC')).toEqual({
			kind: 'cooldown',
			until: '2026-06-17T12:00:00.000Z'
		});
	});

	it('shows a renewed document as ready again', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-10T12:00:00Z') });
		await seed('p_doc', 'UTC', { type: 'document_expiring', days_before: 30 });
		await db.insert(documents).values({
			id: 'p_doc1',
			user_id: 'p_doc',
			vehicle_id: 'p_doc_v',
			name: 'insurance.pdf',
			doc_type: 'papers',
			storage_key: 'files/x/p_doc1.pdf',
			mime_type: 'application/pdf',
			size_bytes: 1,
			expires_at: '2026-06-20'
		});

		await runWorkflowChecks('p_doc');
		expect(await preview('p_doc', 'UTC')).toMatchObject({ kind: 'cooldown' });

		await db.update(documents).set({ expires_at: '2026-08-20' }).where(eq(documents.id, 'p_doc1'));
		expect(await preview('p_doc', 'UTC')).toEqual({
			kind: 'date',
			fireAt: '2026-07-21T00:00:00.000Z'
		});

		await db.update(documents).set({ expires_at: '2026-06-25' }).where(eq(documents.id, 'p_doc1'));
		expect(await preview('p_doc', 'UTC')).toEqual({ kind: 'ready' });
	});
});
