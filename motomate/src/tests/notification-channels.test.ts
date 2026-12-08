import { vi, describe, it, expect, beforeEach } from 'vitest';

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
vi.mock('$app/env', () => ({ dev: false, building: false }));
vi.mock(
	'$app/env/private',
	() => new Proxy({ AUTH_SECRET: 'x'.repeat(32), SMTP_HOST: 'smtp.test' }, { has: () => true })
);
vi.mock('#lib/server/vapid.js', () => ({
	getVapidConfig: () => ({ publicKey: 'p', privateKey: 'k', subject: 'mailto:a@b.test' })
}));

const sent = vi.hoisted(() => ({ mail: null as null | { html: string }, push: [] as string[] }));
vi.mock('nodemailer', () => ({
	default: {
		createTransport: () => ({
			sendMail: async (m: { html: string }) => {
				sent.mail = m;
			}
		})
	}
}));
vi.mock('web-push', () => ({
	default: {
		setVapidDetails: () => {},
		sendNotification: async (sub: { endpoint: string }) => {
			sent.push.push(sub.endpoint);
			if (sub.endpoint.includes('gone'))
				throw Object.assign(new Error('Gone'), { statusCode: 410 });
			if (sub.endpoint.includes('down'))
				throw Object.assign(new Error('Down'), { statusCode: 503 });
		}
	}
}));

import { db, sqlite } from '#lib/db/index.js';
import { users, push_subscriptions } from '#lib/db/schema.js';
import { dispatchEmail } from '#lib/workflow/channels/email.js';
import { dispatchPush } from '#lib/workflow/channels/push.js';
import { PushSubscriptionSchema } from '#lib/validators/schemas.js';

const keys = { p256dh: 'p', auth: 'a' };

beforeEach(async () => {
	sqlite.exec('delete from push_subscriptions; delete from users;');
	sent.mail = null;
	sent.push = [];
	await db.insert(users).values({ id: 'u1', email: 'u@example.com' });
});

describe('dispatchEmail', () => {
	it('escapes user text in the HTML part', async () => {
		await dispatchEmail('u@example.com', 'T', 'Bike <a href="https://x.test">x</a>\nline');
		expect(sent.mail!.html).toBe(
			'<p>Bike &lt;a href=&quot;https://x.test&quot;&gt;x&lt;/a&gt;<br/>line</p>'
		);
	});
});

describe('dispatchPush', () => {
	it('deletes subscriptions that return 404 or 410 and rethrows other errors', async () => {
		await db.insert(push_subscriptions).values([
			{ id: 's1', user_id: 'u1', endpoint: 'https://push.test/gone', keys },
			{ id: 's2', user_id: 'u1', endpoint: 'https://push.test/down', keys },
			{ id: 's3', user_id: 'u1', endpoint: 'https://push.test/ok', keys }
		]);
		await expect(dispatchPush('u1', 'T', 'B')).rejects.toThrow('Down');
		expect(sent.push).toHaveLength(3);
		const left = await db.query.push_subscriptions.findMany();
		expect(left.map((s) => s.id).sort()).toEqual(['s2', 's3']);
	});
});

describe('PushSubscriptionSchema', () => {
	it('accepts an https endpoint with keys', () => {
		expect(
			PushSubscriptionSchema.safeParse({ endpoint: 'https://push.test/x', keys }).success
		).toBe(true);
	});

	it.each([
		{ endpoint: 'http://169.254.169.254/latest', keys },
		{ endpoint: 'file:///etc/passwd', keys },
		{ endpoint: 'https://push.test/x' },
		{ endpoint: 'https://push.test/x', keys: { p256dh: '', auth: 'a' } }
	])('rejects %o', (sub) => {
		expect(PushSubscriptionSchema.safeParse(sub).success).toBe(false);
	});
});
