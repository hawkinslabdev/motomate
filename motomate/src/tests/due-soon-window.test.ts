import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest';

vi.mock('#lib/db/index.js', async () => {
	const { default: Database } = await import('better-sqlite3');
	const { drizzle } = await import('drizzle-orm/better-sqlite3');
	const { migrate } = await import('drizzle-orm/better-sqlite3/migrator');
	const schema = await import('#lib/db/schema.js');
	const sqlite = new Database(':memory:');
	const db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: 'drizzle' });
	return { db, sqlite };
});

import { eq } from 'drizzle-orm';
import { db, sqlite } from '#lib/db/index.js';
import { users, vehicles } from '#lib/db/schema.js';
import {
	createTaskTemplate,
	createTracker,
	recomputeTrackerStatuses
} from '#lib/db/repositories/maintenance.js';

const U = 'u1';
const V = 'v1';

beforeAll(async () => {
	await db.insert(users).values({ id: U, email: 'u1@example.com' });
	await db.insert(vehicles).values({
		id: V,
		user_id: U,
		name: 'Bike',
		make: 'Honda',
		model: 'CB',
		year: 2020,
		current_odometer: 0
	});
	const tmpl = await createTaskTemplate(U, { vehicle_id: V, name: 'Oil', interval_km: 6000 });
	await createTracker(V, tmpl.id, 0);
});

afterAll(() => sqlite.close());

async function statusAt(odometer: number, window?: 'conservative' | 'balanced' | 'early') {
	await db
		.update(users)
		.set({ settings: (window ? { due_soon_window: window } : {}) as never })
		.where(eq(users.id, U));
	await db
		.update(vehicles)
		.set({ current_odometer: odometer, current_measurement: odometer })
		.where(eq(vehicles.id, V));
	const [t] = await recomputeTrackerStatuses(V, odometer);
	return t.status;
}

describe('due soon window', () => {
	it('defaults to the balanced 500 km window', async () => {
		expect(await statusAt(5400)).toBe('ok');
		expect(await statusAt(5600)).toBe('due');
	});

	it('warns later with conservative and earlier with early', async () => {
		expect(await statusAt(5600, 'conservative')).toBe('ok');
		expect(await statusAt(5800, 'conservative')).toBe('due');
		expect(await statusAt(5000, 'early')).toBe('due');
		expect(await statusAt(4700, 'early')).toBe('ok');
	});

	it('marks overdue regardless of window', async () => {
		expect(await statusAt(6100, 'early')).toBe('overdue');
	});
});
