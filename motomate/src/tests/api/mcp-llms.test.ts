import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock(
	'$app/env/private',
	() => new Proxy({}, { get: (_: unknown, k: string) => process.env[k], has: () => true })
);
vi.mock('$app/env/public', () => ({ PUBLIC_APP_URL: '' }));

import { GET as llms } from '../../routes/llms.txt/+server.js';
import { GET as llmsFull } from '../../routes/llms-full.txt/+server.js';
import { instructions, listTools } from '#lib/mcp/llms.js';

const get = (handler: typeof llms, path: string) =>
	handler({ url: new URL(`https://moto.example.com${path}`) } as never) as Promise<Response>;

afterEach(() => {
	delete process.env.MCP_ENABLED;
});

describe('llms.txt and llms-full.txt', () => {
	it('returns 404 for both files when MCP_ENABLED is false', async () => {
		process.env.MCP_ENABLED = 'false';
		expect((await get(llms, '/llms.txt')).status).toBe(404);
		expect((await get(llmsFull, '/llms-full.txt')).status).toBe(404);
	});

	it('returns both files as markdown without authentication', async () => {
		for (const [handler, path] of [
			[llms, '/llms.txt'],
			[llmsFull, '/llms-full.txt']
		] as const) {
			const res = await get(handler, path);
			expect(res.status).toBe(200);
			expect(res.headers.get('content-type')).toContain('text/markdown');
			expect(await res.text()).toContain('https://moto.example.com/');
		}
	});

	it('lists every registered tool in llms-full.txt', async () => {
		const text = await (await get(llmsFull, '/llms-full.txt')).text();
		const tools = await listTools('read_write', true);
		expect(tools).toHaveLength(15);
		for (const tool of tools) expect(text).toContain(`### ${tool.name}`);
	});

	it('keeps instructions under 2000 characters and both files free of em dashes', async () => {
		expect(instructions.length).toBeLessThan(2000);
		expect(instructions).toContain('## Rules');
		const full = await (await get(llmsFull, '/llms-full.txt')).text();
		const index = await (await get(llms, '/llms.txt')).text();
		expect(full + index + instructions).not.toContain('—');
	});

	it('keeps both files out of shared caches', async () => {
		for (const [handler, path] of [
			[llms, '/llms.txt'],
			[llmsFull, '/llms-full.txt']
		] as const) {
			expect((await get(handler, path)).headers.get('cache-control')).toBe('private, max-age=3600');
		}
	});

	it('throws a clear error when tools/list returns no tools', async () => {
		vi.resetModules();
		vi.doMock('@modelcontextprotocol/server', async (original) => ({
			...(await original<typeof import('@modelcontextprotocol/server')>()),
			createMcpHandler: () => ({
				fetch: async () =>
					new Response('event: message\ndata: {"jsonrpc":"2.0","id":1,"error":{"code":-1}}\n\n')
			})
		}));
		const fresh = await import('#lib/mcp/llms.js');
		await expect(fresh.listTools('read', false)).rejects.toThrow('tools/list failed');
		vi.doUnmock('@modelcontextprotocol/server');
	});
});
