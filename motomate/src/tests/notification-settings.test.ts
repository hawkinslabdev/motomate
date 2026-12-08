import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest';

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
vi.mock(
	'$app/env/public',
	() => new Proxy({ PUBLIC_APP_URL: 'https://moto.test' }, { has: () => true })
);
vi.mock('#lib/server/vapid.js', () => ({ getVapidConfig: () => ({ publicKey: 'p' }) }));

const mail = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[] }));
vi.mock('nodemailer', () => ({
	default: {
		createTransport: () => ({
			sendMail: async (m: { to: string; text: string }) => {
				mail.sent.push(m);
			}
		})
	}
}));

import { db, sqlite } from '#lib/db/index.js';
import { users } from '#lib/db/schema.js';
import { getUserById } from '#lib/db/repositories/users.js';
import { decryptSecret, redactCredentials } from '#lib/server/secrets.js';
import { actions } from '../routes/(app)/settings/notifications/+page.server.js';
import { GET as confirm } from '../routes/(app)/settings/notifications/confirm/+server.js';

const U = 'u_notify';
const URL_ = new URL('https://moto.test/settings/notifications');

function form(fields: Record<string, string>) {
	const fd = new FormData();
	for (const [k, v] of Object.entries(fields)) fd.append(k, v);
	return fd;
}

function save(fields: Record<string, string>) {
	return actions.saveChannels!({
		request: { formData: async () => form(fields) },
		locals: { user: { id: U } },
		url: URL_
	} as never) as Promise<Record<string, unknown>>;
}

async function channels() {
	return (await getUserById(U))!.settings!.notification_channels!;
}

async function confirmLink(link: string, userId = U): Promise<string> {
	try {
		await confirm({ url: new URL(link), locals: { user: { id: userId } } } as never);
	} catch (e) {
		return (e as { location: string }).location;
	}
	throw new Error('expected a redirect');
}

beforeEach(async () => {
	sqlite.exec('delete from users;');
	mail.sent = [];
	await db.insert(users).values({ id: U, email: 'owner@example.com' });
});

afterAll(() => sqlite.close());

describe('webhook authorization header', () => {
	it('is stored encrypted and removed from the session user', async () => {
		await save({
			webhook_enabled: 'true',
			webhook_url: 'https://hook.test/a',
			webhook_auth_header: 'Bearer s3cret'
		});
		const stored = (await channels()).webhook!.auth_header!;
		expect(stored).not.toContain('s3cret');
		expect(decryptSecret(stored)).toBe('Bearer s3cret');
		const redacted = redactCredentials((await getUserById(U))!);
		expect(redacted.settings?.notification_channels?.webhook?.auth_header).toBeUndefined();
	});

	it('is reused when the field is empty and the URL is unchanged', async () => {
		await save({ webhook_url: 'https://hook.test/a', webhook_auth_header: 'Bearer s3cret' });
		await save({ webhook_url: 'https://hook.test/a' });
		expect(decryptSecret((await channels()).webhook!.auth_header)).toBe('Bearer s3cret');
	});

	it('is required again when the URL changes', async () => {
		await save({ webhook_url: 'https://hook.test/a', webhook_auth_header: 'Bearer s3cret' });
		const result = await save({ webhook_url: 'https://attacker.test/' });
		expect(result).toMatchObject({ status: 400 });
		expect((await channels()).webhook!.url).toBe('https://hook.test/a');
	});

	it('is removed on request', async () => {
		await save({ webhook_url: 'https://hook.test/a', webhook_auth_header: 'Bearer s3cret' });
		await save({ webhook_url: 'https://hook.test/a', webhook_auth_clear: 'true' });
		expect((await channels()).webhook!.auth_header).toBe('');
	});
});

describe('notification email address', () => {
	it('confirms the account email without a link', async () => {
		await save({ email_enabled: 'true', email_address: 'Owner@example.com' });
		expect(mail.sent).toHaveLength(0);
		expect((await channels()).email!.verified_address).toBe('Owner@example.com');
	});

	it('sends a confirmation link for another address and confirms it', async () => {
		const result = await save({ email_enabled: 'true', email_address: 'other@example.com' });
		expect(result).toMatchObject({ confirmationSent: true });
		expect((await channels()).email!.verified_address).toBe('');
		expect(mail.sent[0].to).toBe('other@example.com');

		const link = /https:\/\/moto\.test\S+/.exec(mail.sent[0].text)![0];
		expect(await confirmLink(link, 'u_someone_else')).toContain('confirmed=0');
		expect(await confirmLink(link)).toContain('confirmed=1');
		expect((await channels()).email!.verified_address).toBe('other@example.com');
	});

	it('rejects a link for an address that was replaced', async () => {
		await save({ email_address: 'first@example.com' });
		const link = /https:\/\/moto\.test\S+/.exec(mail.sent[0].text)![0];
		await save({ email_address: 'second@example.com' });
		expect(await confirmLink(link)).toContain('confirmed=0');
		expect((await channels()).email!.verified_address).toBe('');
	});

	it('does not send a new link when the saved address is unchanged', async () => {
		await save({ email_address: 'other@example.com' });
		await save({ email_address: 'other@example.com', push_enabled: 'true' });
		expect(mail.sent).toHaveLength(1);
	});

	it('ignores a verified address posted by the client', async () => {
		await save({ email_address: 'victim@example.com', verified_address: 'victim@example.com' });
		expect((await channels()).email!.verified_address).toBe('');
	});
});
