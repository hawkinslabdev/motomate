import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'node:crypto';

vi.mock(
	'$app/env/private',
	() => new Proxy({}, { get: (_: unknown, k: string) => process.env[k], has: () => true })
);
vi.mock('$app/env/public', () => ({ PUBLIC_APP_URL: '' }));

import { verifyAccessToken } from '#lib/mcp/oidc.js';

const ISSUER = 'https://idp.example.com';
const RESOURCE = 'https://moto.example.com/api/mcp';
const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');

function sign(claims: Record<string, unknown>, alg = 'RS256', kid = 'rsa1') {
	const head = `${b64({ alg, kid, typ: 'JWT' })}.${b64(claims)}`;
	const sig =
		alg === 'ES256'
			? crypto.sign('sha256', Buffer.from(head), { key: ec.privateKey, dsaEncoding: 'ieee-p1363' })
			: crypto.sign('sha256', Buffer.from(head), rsa.privateKey);
	return `${head}.${sig.toString('base64url')}`;
}

const now = () => Math.floor(Date.now() / 1000);
const valid = () => ({
	iss: ISSUER,
	sub: 'sub_1',
	aud: 'motomate',
	scope: 'openid email',
	exp: now() + 300
});

beforeAll(() => {
	Object.assign(process.env, {
		OIDC_ISSUER: ISSUER,
		OIDC_CLIENT_ID: 'motomate',
		OIDC_CLIENT_SECRET: 'secret'
	});
	const keys = [
		{ ...rsa.publicKey.export({ format: 'jwk' }), kid: 'rsa1' },
		{ ...ec.publicKey.export({ format: 'jwk' }), kid: 'ec1' }
	];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string) =>
			String(url).endsWith('/.well-known/openid-configuration')
				? Response.json({
						issuer: ISSUER,
						authorization_endpoint: `${ISSUER}/authorize`,
						token_endpoint: `${ISSUER}/token`,
						userinfo_endpoint: `${ISSUER}/userinfo`,
						jwks_uri: `${ISSUER}/jwks`
					})
				: Response.json({ keys })
		)
	);
});

beforeEach(() => delete process.env.MCP_OIDC_AUDIENCE);
afterEach(() => delete process.env.MCP_OIDC_AUDIENCE);

describe('verifyAccessToken', () => {
	it('returns the subject of a valid RS256 token for the MotoMate client', async () => {
		expect(await verifyAccessToken(sign(valid()), RESOURCE)).toBe('sub_1');
	});

	it('returns the subject of a valid ES256 token', async () => {
		expect(await verifyAccessToken(sign(valid(), 'ES256', 'ec1'), RESOURCE)).toBe('sub_1');
	});

	it('accepts the resource URL as audience', async () => {
		expect(await verifyAccessToken(sign({ ...valid(), aud: [RESOURCE] }), RESOURCE)).toBe('sub_1');
	});

	it('accepts a token whose authorized party is the MotoMate client', async () => {
		const token = sign({ ...valid(), aud: 'account', azp: 'motomate' });
		expect(await verifyAccessToken(token, RESOURCE)).toBe('sub_1');
	});

	it('rejects a token issued for another client', async () => {
		const token = sign({ ...valid(), aud: 'grafana', azp: 'grafana' });
		expect(await verifyAccessToken(token, RESOURCE)).toBeNull();
	});

	it('uses MCP_OIDC_AUDIENCE when set', async () => {
		process.env.MCP_OIDC_AUDIENCE = 'claude-client';
		expect(await verifyAccessToken(sign(valid()), RESOURCE)).toBeNull();
		const token = sign({ ...valid(), aud: 'claude-client' });
		expect(await verifyAccessToken(token, RESOURCE)).toBe('sub_1');
	});

	it.each([
		['without scope', { scope: undefined }],
		['with a nonce', { nonce: 'n1' }],
		['with typ ID', { typ: 'ID' }]
	])('rejects an ID token %s', async (_name, extra) => {
		expect(await verifyAccessToken(sign({ ...valid(), ...extra }), RESOURCE)).toBeNull();
	});

	it('accepts scp instead of scope', async () => {
		const token = sign({ ...valid(), scope: undefined, scp: ['mcp'] });
		expect(await verifyAccessToken(token, RESOURCE)).toBe('sub_1');
	});

	it('rejects an expired token', async () => {
		expect(await verifyAccessToken(sign({ ...valid(), exp: now() - 120 }), RESOURCE)).toBeNull();
	});

	it('rejects a token from another issuer', async () => {
		const token = sign({ ...valid(), iss: 'https://evil.example.com' });
		expect(await verifyAccessToken(token, RESOURCE)).toBeNull();
	});

	it('rejects a tampered payload', async () => {
		const [h, , s] = sign(valid()).split('.');
		const token = `${h}.${b64({ ...valid(), sub: 'admin' })}.${s}`;
		expect(await verifyAccessToken(token, RESOURCE)).toBeNull();
	});

	it.each(['none', 'HS256'])('rejects alg %s', async (alg) => {
		const token = `${b64({ alg, kid: 'rsa1' })}.${b64(valid())}.`;
		expect(await verifyAccessToken(token, RESOURCE)).toBeNull();
	});

	it('rejects an RSA token signed with an unknown key', async () => {
		const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
		const head = `${b64({ alg: 'RS256', kid: 'rsa1' })}.${b64(valid())}`;
		const sig = crypto.sign('sha256', Buffer.from(head), other.privateKey).toString('base64url');
		expect(await verifyAccessToken(`${head}.${sig}`, RESOURCE)).toBeNull();
	});

	it('rejects a token that is not a JWT', async () => {
		expect(await verifyAccessToken('opaque-token', RESOURCE)).toBeNull();
	});
});
