import { vi, describe, it, expect, afterAll, afterEach } from 'vitest';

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
import { users, vehicles, workflow_rules, notifications, documents } from '#lib/db/schema.js';
import { runWorkflowChecks } from '#lib/workflow/engine.js';
import { localToday, activeCooldowns } from '#lib/workflow/engine-utils.js';
import type { RuleTrigger } from '#lib/db/schema.js';

afterAll(() => sqlite.close());
afterEach(() => vi.useRealTimers());

async function seed(user: string, timezone: string, trigger: RuleTrigger) {
	await db.insert(users).values({ id: user, email: `${user}@example.com`, timezone });
	await db.insert(vehicles).values({
		id: `${user}_v`,
		user_id: user,
		name: 'Bike',
		make: 'Honda',
		model: 'CB',
		year: 2020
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

async function count(user: string): Promise<number> {
	return (await db.query.notifications.findMany({ where: eq(notifications.user_id, user) })).length;
}

describe('localToday', () => {
	it('returns the calendar date in the user timezone', () => {
		const now = new Date('2026-06-10T13:00:00Z');
		expect(localToday('Pacific/Auckland', now).toISOString()).toBe('2026-06-11T00:00:00.000Z');
		expect(localToday('Europe/Amsterdam', now).toISOString()).toBe('2026-06-10T00:00:00.000Z');
		expect(localToday('Not/AZone', now).toISOString()).toBe('2026-06-10T00:00:00.000Z');
	});
});

describe('activeCooldowns', () => {
	it('drops entries older than the cooldown', () => {
		const now = Date.parse('2026-06-10T12:00:00Z');
		const raw = JSON.stringify({ a: '2026-06-10T00:00:00Z', b: '2026-06-01T00:00:00Z' });
		expect(activeCooldowns(raw, 24, now)).toEqual({ a: '2026-06-10T00:00:00Z' });
	});
});

describe('calendar date rule', () => {
	it('fires on the date in the user timezone', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-10T13:00:00Z') });
		await seed('u_nz', 'Pacific/Auckland', { type: 'calendar_date', month: 6, day: 11 });
		await seed('u_nl', 'Europe/Amsterdam', { type: 'calendar_date', month: 6, day: 11 });

		await runWorkflowChecks('u_nz');
		await runWorkflowChecks('u_nl');

		expect(await count('u_nz')).toBe(1);
		expect(await count('u_nl')).toBe(0);
	});
});

describe('document expiry rule', () => {
	it('notifies again when the document gets a new expiry date', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-10T10:00:00Z') });
		const user = 'u_doc';
		await seed(user, 'Europe/Amsterdam', { type: 'document_expiring', days_before: 30 });
		await db.insert(documents).values({
			id: 'doc1',
			user_id: user,
			vehicle_id: `${user}_v`,
			name: 'insurance.pdf',
			doc_type: 'papers',
			storage_key: 'files/x/doc1.pdf',
			mime_type: 'application/pdf',
			size_bytes: 1,
			expires_at: '2026-06-20'
		});

		await runWorkflowChecks(user);
		await runWorkflowChecks(user);
		expect(await count(user)).toBe(1);

		await db.update(documents).set({ expires_at: '2026-06-25' }).where(eq(documents.id, 'doc1'));
		await runWorkflowChecks(user);
		expect(await count(user)).toBe(2);
	});
});

describe('rule vehicle ownership', () => {
	it('ignores a vehicle_id that belongs to another user', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-10T12:00:00Z') });
		await seed('u_owner', 'UTC', { type: 'no_odometer_update', days: 1 });
		await seed('u_other', 'UTC', { type: 'no_odometer_update', days: 1 });
		await db.update(vehicles).set({ created_at: '2020-01-01T00:00:00Z' });
		await db
			.update(workflow_rules)
			.set({ vehicle_id: 'u_owner_v' })
			.where(eq(workflow_rules.id, 'u_other_r'));

		await runWorkflowChecks();

		expect(await count('u_owner')).toBe(1);
		expect(await count('u_other')).toBe(0);
	});
});
