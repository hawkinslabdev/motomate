import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';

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
vi.mock(
	'$app/env/private',
	() =>
		new Proxy(new Proxy({}, { get: (_: unknown, k: string) => process.env[k] ?? 'x'.repeat(32) }), {
			has: () => true
		})
);
vi.mock('$app/env/public', () => ({ PUBLIC_APP_URL: '', PUBLIC_DEMO_ENABLED: 'false' }));
vi.mock('#lib/auth/index.js', () => ({
	lucia: {
		sessionCookieName: 'session',
		validateSession: vi.fn(async () => ({ session: null, user: null })),
		createBlankSessionCookie: () => ({ name: 'session', value: '', attributes: {} })
	},
	adapter: {}
}));
vi.mock('#lib/server/scheduler.js', () => ({ initScheduler: vi.fn() }));
vi.mock('#lib/workflow/engine.js', () => ({ runWorkflowChecks: vi.fn(async () => {}) }));
vi.mock('#lib/mcp/oidc.js', () => ({
	verifyAccessToken: vi.fn(async (token: string) => (token === 'oidc-good' ? 'sub_1' : null))
}));
vi.mock('#lib/auth/oidc.js', async (original) => ({
	...(await original<typeof import('#lib/auth/oidc.js')>()),
	discoverOidc: vi.fn(async () => ({ issuer: 'https://idp.example.com/' }))
}));

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { eq } from 'drizzle-orm';
import { db } from '#lib/db/index.js';
import {
	users,
	vehicles,
	service_logs,
	api_keys,
	odometer_logs,
	vehicle_notes
} from '#lib/db/schema.js';
import { createApiKey } from '#lib/db/repositories/api-keys.js';
import { handle } from '../../hooks.server.js';
import * as mcpRoute from '../../routes/api/mcp/+server.js';
import * as vehiclesRoute from '../../routes/api/v1/vehicles/+server.js';
import * as vehicleRoute from '../../routes/api/v1/vehicles/[id]/+server.js';
import * as notesRoute from '../../routes/api/v1/vehicles/[id]/notes/+server.js';
import * as serviceLogsRoute from '../../routes/api/v1/vehicles/[id]/service-logs/+server.js';
import * as odometerRoute from '../../routes/api/v1/vehicles/[id]/odometer/+server.js';
import * as resourceRoute from '../../routes/.well-known/oauth-protected-resource/[...rest]/+server.js';

const ORIGIN = 'https://moto.example.com';

const ROUTES: [RegExp, string, Record<string, unknown>, string?][] = [
	[
		/^\/\.well-known\/oauth-protected-resource\/?(.*)$/,
		'/.well-known/oauth-protected-resource/[...rest]',
		resourceRoute,
		'rest'
	],
	[/^\/api\/mcp$/, '/api/mcp', mcpRoute],
	[/^\/api\/v1\/vehicles$/, '/api/v1/vehicles', vehiclesRoute],
	[/^\/api\/v1\/vehicles\/([^/]+)$/, '/api/v1/vehicles/[id]', vehicleRoute],
	[/^\/api\/v1\/vehicles\/([^/]+)\/notes$/, '/api/v1/vehicles/[id]/notes', notesRoute],
	[
		/^\/api\/v1\/vehicles\/([^/]+)\/service-logs$/,
		'/api/v1/vehicles/[id]/service-logs',
		serviceLogsRoute
	],
	[/^\/api\/v1\/vehicles\/([^/]+)\/odometer$/, '/api/v1/vehicles/[id]/odometer', odometerRoute]
];

// Mirrors SvelteKit: same-origin event.fetch re-enters handle and forwards Authorization.
async function request(req: Request, isSubRequest = false): Promise<Response> {
	const url = new URL(req.url);
	const match = ROUTES.map(([re, id, mod, param = 'id']) => ({
		m: url.pathname.match(re),
		id,
		mod,
		param
	})).find((r) => r.m);
	const params: Record<string, string> =
		match?.m?.[1] !== undefined ? { [match.param]: decodeURIComponent(match.m[1]) } : {};
	const event = {
		url,
		request: req,
		locals: {} as Record<string, unknown>,
		params,
		route: { id: match?.id ?? null },
		isSubRequest,
		cookies: { get: () => undefined, set: vi.fn() },
		fetch: (input: string, init?: RequestInit) => {
			const sub = new Request(new URL(input, url), init);
			const auth = req.headers.get('authorization');
			if (auth && !sub.headers.has('authorization')) sub.headers.set('authorization', auth);
			if (sub.method !== 'GET') sub.headers.set('origin', ORIGIN);
			return request(sub, true);
		}
	};
	return handle({
		event: event as never,
		resolve: async () => {
			const fn = match?.mod[req.method] as ((e: unknown) => Promise<Response>) | undefined;
			return fn ? fn(event) : new Response('Not found', { status: 404 });
		}
	});
}

async function connect(key: string) {
	const client = new Client({ name: 'test', version: '1.0.0' });
	await client.connect(
		new StreamableHTTPClientTransport(new URL(`${ORIGIN}/api/mcp`), {
			fetch: (url, init) => {
				const req = new Request(url, init);
				req.headers.set('authorization', `Bearer ${key}`);
				return request(req);
			}
		})
	);
	return client;
}

const post = (path: string, key: string, body: unknown = {}) =>
	request(
		new Request(`${ORIGIN}${path}`, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${key}`,
				'content-type': 'application/json',
				accept: 'application/json, text/event-stream'
			},
			body: JSON.stringify(body)
		})
	);

let readKey: string;
let writeKey: string;

beforeAll(async () => {
	await db.insert(users).values([
		{
			id: 'u_1',
			email: 'owner@example.com',
			settings: {
				currency: 'EUR',
				locale: 'en',
				oidc_sub: 'sub_1',
				mcp: { enabled: true }
			} as never
		},
		{ id: 'u_2', email: 'other@example.com' }
	]);
	await db.insert(vehicles).values([
		{ id: 'v_1', user_id: 'u_1', name: 'Vespa', make: 'Piaggio', model: 'GTS', year: 2020 },
		{ id: 'v_2', user_id: 'u_2', name: 'Honda', make: 'Honda', model: 'CB', year: 2019 }
	]);
	readKey = (await createApiKey('u_1', 'read', 'read')).plaintext;
	writeKey = (await createApiKey('u_1', 'write', 'read_write')).plaintext;
});

describe('MCP through the real hook', () => {
	it('lets a read key POST to /api/mcp and lists read tools only', async () => {
		const client = await connect(readKey);
		const { tools } = await client.listTools();
		await client.close();
		expect(tools).toHaveLength(9);
	});

	it.each(['/api/mcp/', '/api/MCP', '/api/%6Dcp'])('blocks a read key POST to %s', async (path) => {
		const res = await post(path, readKey);
		expect(res.status).toBe(403);
	});

	it('blocks a read key POST to a v1 write route', async () => {
		const res = await post('/api/v1/vehicles/v_1/notes', readKey, { content: 'x' });
		expect(res.status).toBe(403);
	});

	it('refuses a vehicle of another user', async () => {
		const client = await connect(writeKey);
		const result = (await client.callTool({
			name: 'motomate_get_vehicle',
			arguments: { vehicle_id: 'v_2' }
		})) as { isError?: boolean; content: { text: string }[] };
		const logged = (await client.callTool({
			name: 'motomate_log_odometer',
			arguments: { vehicle_id: 'v_2', odometer: 10, recorded_at: '2026-06-01' }
		})) as { isError?: boolean };
		await client.close();
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain('Vehicle not found');
		expect(logged.isError).toBe(true);
	});

	it('logs a service once and returns duplicate on the second call', async () => {
		const client = await connect(writeKey);
		const args = {
			vehicle_id: 'v_1',
			performed_at: '2026-06-01',
			odometer_at_service: 1200,
			cost: 45.5
		};
		const first = (await client.callTool({ name: 'motomate_log_service', arguments: args })) as {
			isError?: boolean;
			structuredContent: { duplicate: boolean };
		};
		const second = (await client.callTool({ name: 'motomate_log_service', arguments: args })) as {
			structuredContent: { duplicate: boolean };
		};
		await client.close();
		expect(first.isError).toBeFalsy();
		expect(first.structuredContent.duplicate).toBe(false);
		expect(second.structuredContent.duplicate).toBe(true);
		const rows = await db.select().from(service_logs).where(eq(service_logs.vehicle_id, 'v_1'));
		expect(rows).toHaveLength(1);
		expect(rows[0].cost_cents).toBe(4550);
		const v = await db.query.vehicles.findFirst({ where: eq(vehicles.id, 'v_1') });
		expect(v!.current_odometer).toBe(1200);
	});

	it('returns the id of a new odometer reading', async () => {
		const client = await connect(writeKey);
		const result = (await client.callTool({
			name: 'motomate_log_odometer',
			arguments: { vehicle_id: 'v_1', odometer: 1300, recorded_at: '2026-06-02' }
		})) as { structuredContent: { duplicate: boolean; id: string } };
		await client.close();
		const row = await db.query.odometer_logs.findFirst({
			where: eq(odometer_logs.id, result.structuredContent.id)
		});
		expect(result.structuredContent.duplicate).toBe(false);
		expect(row?.odometer).toBe(1300);
	});

	it('filters notes by the local date of the user', async () => {
		await db.insert(vehicle_notes).values({
			id: 'n_late',
			vehicle_id: 'v_1',
			user_id: 'u_1',
			content: 'Late night chain check',
			created_at: '2026-06-01 22:30:00',
			updated_at: '2026-06-01 22:30:00'
		});
		const total = async (day: string) =>
			(
				await (
					await request(
						new Request(`${ORIGIN}/api/v1/vehicles/v_1/notes?from=${day}&to=${day}`, {
							headers: { authorization: `Bearer ${readKey}` }
						})
					)
				).json()
			).total;
		expect(await total('2026-06-02')).toBe(1);
		expect(await total('2026-06-01')).toBe(0);
	});

	it('filters service logs by date and text', async () => {
		const client = await connect(writeKey);
		const total = async (args: Record<string, unknown>) =>
			(
				(await client.callTool({
					name: 'motomate_get_service_logs',
					arguments: { vehicle_id: 'v_1', ...args }
				})) as { structuredContent: { total: number } }
			).structuredContent.total;
		expect(await total({ from: '2026-06-01', to: '2026-06-01' })).toBe(1);
		expect(await total({ from: '2026-06-02' })).toBe(0);
		expect(await total({ query: 'no such text' })).toBe(0);
		await client.close();
	});

	it('rejects an invalid date filter in v1', async () => {
		const res = await request(
			new Request(`${ORIGIN}/api/v1/vehicles/v_1/service-logs?from=June`, {
				headers: { authorization: `Bearer ${readKey}` }
			})
		);
		expect(res.status).toBe(400);
		expect((await res.json()).code).toBe('VALIDATION_ERROR');
	});

	it('applies a key MCP switch on the next request', async () => {
		await db.update(api_keys).set({ mcp: false }).where(eq(api_keys.name, 'write'));
		const res = await post('/api/mcp', writeKey, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
		await db.update(api_keys).set({ mcp: true }).where(eq(api_keys.name, 'write'));
		expect(res.status).toBe(403);
		expect((await res.json()).code).toBe('MCP_KEY_DISABLED');
	});

	it('returns 401 for an unknown key', async () => {
		const res = await post('/api/mcp', 'mm_' + 'f'.repeat(64), {
			jsonrpc: '2.0',
			id: 1,
			method: 'tools/list'
		});
		expect(res.status).toBe(401);
	});
});

describe('MCP with OIDC access tokens', () => {
	afterEach(() => {
		delete process.env.MCP_OIDC;
	});

	const get = (path: string, token?: string) =>
		request(
			new Request(`${ORIGIN}${path}`, {
				headers: token ? { authorization: `Bearer ${token}` } : {}
			})
		);

	it('accepts a valid token on /api/mcp and its v1 calls', async () => {
		process.env.MCP_OIDC = 'true';
		const client = await connect('oidc-good');
		const { tools } = await client.listTools();
		const result = (await client.callTool({
			name: 'motomate_get_vehicle',
			arguments: { vehicle_id: 'v_1' }
		})) as { isError?: boolean };
		await client.close();
		expect(tools).toHaveLength(14);
		expect(result.isError).toBeFalsy();
	});

	it('refuses the token on a direct v1 request', async () => {
		process.env.MCP_OIDC = 'true';
		expect((await get('/api/v1/vehicles', 'oidc-good')).status).toBe(401);
	});

	it('refuses a token that fails verification', async () => {
		process.env.MCP_OIDC = 'true';
		const res = await post('/api/mcp', 'oidc-bad', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
		expect(res.status).toBe(401);
		expect(res.headers.get('www-authenticate')).toContain('resource_metadata=');
	});

	it('refuses OIDC tokens when MCP_OIDC is off', async () => {
		const res = await post('/api/mcp', 'oidc-good', {
			jsonrpc: '2.0',
			id: 1,
			method: 'tools/list'
		});
		expect(res.status).toBe(401);
		expect(res.headers.get('www-authenticate')).toBeNull();
	});

	it('sends an OAuth challenge without credentials only when MCP_OIDC is on', async () => {
		expect((await get('/api/mcp')).headers.get('www-authenticate')).toBeNull();
		process.env.MCP_OIDC = 'true';
		const res = await get('/api/mcp');
		expect(res.status).toBe(401);
		expect(res.headers.get('www-authenticate')).toBe(
			`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`
		);
	});

	it('returns protected resource metadata only when MCP_OIDC is on', async () => {
		expect((await get('/.well-known/oauth-protected-resource/api/mcp')).status).toBe(404);
		process.env.MCP_OIDC = 'true';
		const res = await get('/.well-known/oauth-protected-resource/api/mcp');
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			resource: `${ORIGIN}/api/mcp`,
			authorization_servers: ['https://idp.example.com/']
		});
		expect((await get('/.well-known/oauth-protected-resource/other')).status).toBe(404);
	});
});
