import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock(
	'$app/env/private',
	() => new Proxy({}, { get: (_: unknown, k: string) => process.env[k], has: () => true })
);
vi.mock('$app/env/public', () => ({
	get PUBLIC_DEMO_ENABLED() {
		return process.env.PUBLIC_DEMO_ENABLED;
	},
	PUBLIC_APP_URL: ''
}));

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { POST, GET } from '../../routes/api/mcp/+server.js';
import { MAX_OUTPUT_CHARS, WRITE_LIMIT } from '#lib/mcp/server.js';

type Scope = 'read' | 'read_write';
type V1Call = { method: string; path: string; body?: Record<string, unknown> };

let keySeq = 0;
let calls: V1Call[];
let v1: (call: V1Call) => { status?: number; body: unknown };

const user = (mcp?: { enabled: boolean; allow_delete?: boolean }, currency = 'EUR') => ({
	id: 'u_1',
	timezone: 'Europe/Amsterdam',
	settings: { currency, locale: 'en', mcp }
});

function locals(opts: {
	scope?: Scope;
	mcp?: { enabled: boolean; allow_delete?: boolean } | undefined;
	keyMcp?: boolean;
	apiKey?: boolean;
	currency?: string;
}) {
	return {
		user: user('mcp' in opts ? opts.mcp : { enabled: true }, opts.currency),
		session: null,
		isApiKeyAuth: opts.apiKey ?? true,
		apiKeyId: `k_${++keySeq}`,
		apiKeyScope: opts.scope ?? 'read_write',
		apiKeyMcp: opts.keyMcp ?? true
	};
}

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
	const path = String(input).replace('/api/v1', '');
	const call: V1Call = {
		method: init?.method ?? 'GET',
		path,
		body: init?.body ? JSON.parse(String(init.body)) : undefined
	};
	calls.push(call);
	const { status = 200, body } = v1(call);
	return Response.json(body, { status });
}) as typeof fetch;

function post(l: ReturnType<typeof locals>, request: Request) {
	return POST({ locals: l, request, fetch: fakeFetch, url: new URL(request.url) } as never);
}

async function connect(l: ReturnType<typeof locals>) {
	const client = new Client({ name: 'test', version: '1.0.0' });
	await client.connect(
		new StreamableHTTPClientTransport(new URL('http://localhost/api/mcp'), {
			fetch: (url, init) => post(l, new Request(url, init)) as Promise<Response>
		})
	);
	return client;
}

const rpc = () =>
	new Request('http://localhost/api/mcp', {
		method: 'POST',
		headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
	});

const vehicle = { id: 'v_1', name: 'Vespa', current_odometer: 12_000, odometer_unit: 'km' };

beforeEach(() => {
	calls = [];
	v1 = ({ method, path }) => {
		if (method === 'GET' && path === '/vehicles/v_1') return { body: { data: vehicle } };
		if (method === 'GET' && path.startsWith('/vehicles/v_1/'))
			return { body: { data: [], total: 0 } };
		if (method === 'POST') return { status: 201, body: { data: { id: 'new_1' } } };
		return { status: 404, body: { error: 'Vehicle not found', code: 'NOT_FOUND' } };
	};
});

afterEach(() => {
	delete process.env.MCP_ENABLED;
	delete process.env.PUBLIC_DEMO_ENABLED;
});

describe('MCP request gate', () => {
	it('returns 404 when MCP_ENABLED is false', async () => {
		process.env.MCP_ENABLED = 'false';
		const res = await post(locals({}), rpc());
		expect(res.status).toBe(404);
		expect((await GET({} as never)).status).toBe(404);
	});

	it('returns 401 for a session without an API key', async () => {
		const res = await post(locals({ apiKey: false }), rpc());
		expect(res.status).toBe(401);
	});

	it('returns 403 MCP_DEMO in demo mode', async () => {
		process.env.PUBLIC_DEMO_ENABLED = 'true';
		const res = await post(locals({}), rpc());
		expect(res.status).toBe(403);
		expect((await res.json()).code).toBe('MCP_DEMO');
	});

	it('returns 403 MCP_DISABLED when the user switch is off', async () => {
		const res = await post(locals({ mcp: undefined }), rpc());
		expect(res.status).toBe(403);
		expect((await res.json()).code).toBe('MCP_DISABLED');
	});

	it('returns 403 MCP_KEY_DISABLED for a key without MCP access', async () => {
		const res = await post(locals({ keyMcp: false }), rpc());
		expect(res.status).toBe(403);
		expect((await res.json()).code).toBe('MCP_KEY_DISABLED');
	});

	it('returns 405 for GET', async () => {
		expect((await GET({} as never)).status).toBe(405);
	});
});

describe('MCP tool registration', () => {
	const names = async (l: ReturnType<typeof locals>) => {
		const client = await connect(l);
		const { tools } = await client.listTools();
		await client.close();
		return tools.map((t) => t.name);
	};

	it('registers 9 read tools for a read key and rejects write calls', async () => {
		const l = locals({ scope: 'read' });
		const list = await names(l);
		expect(list).toHaveLength(9);
		expect(list.every((n) => n.startsWith('motomate_'))).toBe(true);
		const client = await connect(l);
		const result = await client
			.callTool({
				name: 'motomate_log_service',
				arguments: { vehicle_id: 'v_1', performed_at: '2026-01-01', odometer_at_service: 1 }
			})
			.catch((e: Error) => ({ isError: true, content: [{ type: 'text', text: e.message }] }));
		expect(result.isError).toBe(true);
		expect(calls.some((c) => c.method === 'POST')).toBe(false);
	});

	it('registers 14 tools for a read-write key with deletes off', async () => {
		const list = await names(locals({}));
		expect(list).toHaveLength(14);
		expect(list).not.toContain('motomate_delete_entry');
	});

	it('registers 15 tools for a read-write key with deletes on', async () => {
		const list = await names(locals({ mcp: { enabled: true, allow_delete: true } }));
		expect(list).toHaveLength(15);
		expect(list).toContain('motomate_delete_entry');
	});

	it('registers no delete tool for a read key with deletes on', async () => {
		const list = await names(locals({ scope: 'read', mcp: { enabled: true, allow_delete: true } }));
		expect(list).not.toContain('motomate_delete_entry');
	});

	it('sets server instructions from the guide', async () => {
		const client = await connect(locals({}));
		const text = client.getInstructions() ?? '';
		await client.close();
		expect(text).toContain('motomate_list_vehicles');
		expect(text.length).toBeLessThan(2000);
	});
});

describe('MCP tools', () => {
	const call = async (
		l: ReturnType<typeof locals>,
		name: string,
		args: Record<string, unknown>
	) => {
		const client = await connect(l);
		const result = (await client.callTool({ name, arguments: args })) as {
			isError?: boolean;
			structuredContent?: Record<string, unknown>;
			content: { text: string }[];
		};
		await client.close();
		return result;
	};

	const service = {
		vehicle_id: 'v_1',
		performed_at: '2026-06-01',
		odometer_at_service: 12_400,
		tracker_ids: ['t_oil']
	};

	it('returns an error result for an unknown vehicle', async () => {
		const result = await call(locals({}), 'motomate_get_vehicle', { vehicle_id: 'v_other' });
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain('Vehicle not found');
		expect(result.content[0].text).toContain('motomate_list_vehicles');
	});

	it('returns today in the user time zone from list_vehicles', async () => {
		v1 = () => ({ body: { data: [vehicle], total: 1 } });
		const result = await call(locals({}), 'motomate_list_vehicles', {});
		const out = result.structuredContent as { user: { today: string; currency: string } };
		expect(out.user.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		expect(out.user.currency).toBe('EUR');
	});

	it('converts cost in major units to cents', async () => {
		const result = await call(locals({}), 'motomate_log_service', { ...service, cost: 45.5 });
		expect(result.isError).toBeFalsy();
		const write = calls.find((c) => c.method === 'POST')!;
		expect(write.body!.cost_cents).toBe(4550);
		expect(result.structuredContent!.cost_formatted).toBe('€45.50');
	});

	it('converts cost with the app-wide factor of 100 for JPY', async () => {
		await call(locals({ currency: 'JPY' }), 'motomate_log_service', { ...service, cost: 4550 });
		expect(calls.find((c) => c.method === 'POST')!.body!.cost_cents).toBe(455_000);
	});

	it('returns duplicate without a write for an identical service log', async () => {
		const existing = {
			id: 'sl_1',
			performed_at: '2026-06-01',
			odometer_at_service: 12_400,
			tracker_id: 't_oil',
			serviced_tracker_ids: []
		};
		const base = v1;
		v1 = (c) =>
			c.method === 'GET' && c.path.startsWith('/vehicles/v_1/service-logs')
				? { body: { data: [existing], total: 1 } }
				: base(c);
		const result = await call(locals({}), 'motomate_log_service', service);
		expect(result.structuredContent!.duplicate).toBe(true);
		expect(calls.some((c) => c.method === 'POST')).toBe(false);
	});

	it('checks duplicates against entries of the same date', async () => {
		await call(locals({}), 'motomate_log_service', service);
		const lookup = calls.find((c) => c.method === 'GET' && c.path.includes('service-logs'))!;
		expect(lookup.path).toContain('from=2026-06-01&to=2026-06-01');
	});

	it('passes date and search filters to v1', async () => {
		await call(locals({}), 'motomate_get_service_logs', {
			vehicle_id: 'v_1',
			from: '2026-01-01',
			to: '2026-06-30',
			query: 'oil'
		});
		expect(calls[0].path).toBe(
			'/vehicles/v_1/service-logs?limit=50&offset=0&from=2026-01-01&to=2026-06-30&q=oil'
		);
	});

	it('rejects a large odometer jump without confirmation', async () => {
		const l = locals({});
		const args = { vehicle_id: 'v_1', odometer: 124_000, recorded_at: '2026-06-01' };
		const rejected = await call(l, 'motomate_log_odometer', args);
		expect(rejected.isError).toBe(true);
		expect(rejected.content[0].text).toContain('LARGE_JUMP');
		expect(calls.some((c) => c.method === 'POST')).toBe(false);
		const confirmed = await call(l, 'motomate_log_odometer', { ...args, confirm_large_jump: true });
		expect(confirmed.isError).toBeFalsy();
		expect(calls.some((c) => c.method === 'POST')).toBe(true);
	});

	it('rejects the write after the per-key limit', async () => {
		const l = locals({});
		const client = await connect(l);
		const args = { vehicle_id: 'v_1', content: 'x' };
		for (let i = 0; i < WRITE_LIMIT; i++) {
			const r = await client.callTool({ name: 'motomate_add_note', arguments: args });
			expect(r.isError).toBeFalsy();
		}
		const last = (await client.callTool({ name: 'motomate_add_note', arguments: args })) as {
			isError?: boolean;
			content: { text: string }[];
		};
		await client.close();
		expect(last.isError).toBe(true);
		expect(last.content[0].text).toContain('RATE_LIMITED');
	});

	it('truncates list output above the size cap', async () => {
		const big = Array.from({ length: 100 }, (_, i) => ({
			id: `n_${i}`,
			content: 'x'.repeat(1000)
		}));
		v1 = () => ({ body: { data: big, total: 500 } });
		const result = await call(locals({}), 'motomate_get_notes', { vehicle_id: 'v_1', limit: 100 });
		const out = result.structuredContent as {
			truncated: boolean;
			next_offset: number;
			items: unknown[];
		};
		expect(out.truncated).toBe(true);
		expect(out.next_offset).toBe(out.items.length);
		expect(result.content[0].text.length).toBeLessThanOrEqual(MAX_OUTPUT_CHARS);
	});

	it('drops document file URLs', async () => {
		v1 = () => ({
			body: { data: [{ id: 'd_1', name: 'a.pdf', url: '/api/files?key=x' }], total: 1 }
		});
		const result = await call(locals({}), 'motomate_list_documents', { vehicle_id: 'v_1' });
		expect(result.content[0].text).not.toContain('/api/files');
	});

	it('calls the matching DELETE route', async () => {
		v1 = () => ({ body: { data: { deleted: true } } });
		const l = locals({ mcp: { enabled: true, allow_delete: true } });
		const result = await call(l, 'motomate_delete_entry', {
			type: 'expense',
			vehicle_id: 'v_1',
			entry_id: 'f_1'
		});
		expect(result.isError).toBeFalsy();
		expect(calls).toContainEqual({
			method: 'DELETE',
			path: '/vehicles/v_1/finance/f_1',
			body: undefined
		});
	});

	it.each(['..', '../me', 'v_1/notes'])('rejects the ID %s before any v1 call', async (bad) => {
		const result = await call(locals({}), 'motomate_get_vehicle', { vehicle_id: bad });
		expect(result.isError).toBe(true);
		expect(calls).toHaveLength(0);
	});
});
