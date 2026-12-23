import { describe, it, expect, vi } from 'vitest';
import { hash } from '@node-rs/argon2';
import { ARGON2_OPTS } from '#lib/auth/reauth.js';

const ownerHash = hash('right-password', ARGON2_OPTS);

vi.mock('$app/env/private', () => new Proxy({}, { has: () => true }));
vi.mock('$app/env/public', () => new Proxy({}, { has: () => true }));
vi.mock('#lib/auth/index.js', () => ({
	lucia: {
		createSession: vi.fn(async () => ({ id: 's1' })),
		createSessionCookie: vi.fn(() => ({ name: 'auth_session', value: 's1', attributes: {} }))
	}
}));
vi.mock('#lib/db/repositories/users.js', () => ({
	getUserByEmail: vi.fn(async (email: string) =>
		email === 'owner@example.com'
			? { id: 'u1', onboarding_done: true, settings: {}, password_hash: await ownerHash }
			: undefined
	),
	createUser: vi.fn(),
	updateUserSettings: vi.fn()
}));
vi.mock('#lib/auth/registration.js', () => ({ isRegistrationOpen: vi.fn(async () => false) }));
vi.mock('#lib/auth/magic-link.js', () => ({
	createMagicLinkToken: vi.fn(),
	sendMagicLinkEmail: vi.fn(),
	isSmtpConfigured: vi.fn(() => false)
}));
vi.mock('#lib/auth/altcha.js', () => ({ verifyAltcha: vi.fn(async () => true) }));

import { actions } from '../routes/(auth)/login/+page.server.js';

// Every request shares one client address, which is what a reverse proxy or tunnel looks like.
const PROXY_IP = '172.18.0.1';

function attempt(email: string, password = 'wrong-password') {
	const fd = new FormData();
	fd.append('email', email);
	fd.append('password', password);
	return actions.login!({
		request: { formData: async () => fd },
		cookies: { get: vi.fn(), set: vi.fn() },
		getClientAddress: () => PROXY_IP
	} as never) as Promise<{ status: number }>;
}

describe('login rate limiting behind a shared client address', () => {
	it('bounds guessing per account without locking other accounts out', async () => {
		const victim = 'victim@example.com';

		// Burn the victim's bucket: 10 allowed, the 11th is refused.
		for (let i = 0; i < 10; i++) {
			expect((await attempt(victim)).status).toBe(400);
		}
		expect((await attempt(victim)).status).toBe(429);

		// The instance is still usable by everyone else, which the old shared IP bucket prevented.
		expect((await attempt('someone-else@example.com')).status).toBe(400);
	});

	it('does not count successful logins', async () => {
		for (let i = 0; i < 12; i++) {
			await expect(attempt('owner@example.com', 'right-password')).rejects.toMatchObject({
				status: 302
			});
		}
	});

	it('lets a correct password through after the shared address runs out', async () => {
		await Promise.all(Array.from({ length: 100 }, (_, i) => attempt(`junk-${i}@example.com`)));

		expect((await attempt('fresh@example.com')).status).toBe(400);
		expect((await attempt('fresh@example.com')).status).toBe(429);
		await expect(attempt('owner@example.com', 'right-password')).rejects.toMatchObject({
			status: 302
		});
	});

	it('bounds parallel guesses', async () => {
		const results = await Promise.all(
			Array.from({ length: 20 }, () => attempt('parallel@example.com'))
		);
		expect(results.filter((r) => r.status === 400).length).toBeLessThanOrEqual(10);
	});
});
