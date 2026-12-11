import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock(
	'$app/env/private',
	() => new Proxy({}, { get: (_: unknown, k: string) => process.env[k], has: () => true })
);
vi.mock('$app/env/public', () => ({ PUBLIC_APP_URL: '' }));
vi.mock('#lib/db/repositories/api-keys.js', () => ({
	listApiKeys: vi.fn(async () => []),
	createApiKey: vi.fn(),
	revokeApiKey: vi.fn(),
	rotateApiKey: vi.fn(),
	restoreApiKey: vi.fn(),
	deleteApiKey: vi.fn(),
	setApiKeyMcp: vi.fn(async (_u: string, keyId: string) => keyId === 'k_1')
}));
vi.mock('#lib/db/repositories/users.js', () => ({ updateUserSettings: vi.fn(async () => {}) }));

import { actions } from '../../routes/(app)/settings/developer/+page.server.js';
import { updateUserSettings } from '#lib/db/repositories/users.js';
import { setApiKeyMcp } from '#lib/db/repositories/api-keys.js';

type Mcp = { enabled: boolean; allow_delete?: boolean };
const run = (action: keyof typeof actions, form: Record<string, string>, mcp?: Mcp) =>
	(actions[action] as (e: unknown) => Promise<unknown>)({
		request: new Request('https://moto.example.com/settings/developer', {
			method: 'POST',
			body: new URLSearchParams(form)
		}),
		locals: { user: { id: 'u_1', settings: { mcp } } }
	});

beforeEach(() => {
	vi.clearAllMocks();
	delete process.env.MCP_ENABLED;
});

describe('developer settings MCP actions', () => {
	it('keeps deletes on when MCP stays on', async () => {
		await run('toggleMcp', { enabled: 'true' }, { enabled: true, allow_delete: true });
		expect(updateUserSettings).toHaveBeenCalledWith('u_1', {
			mcp: { enabled: true, allow_delete: true }
		});
	});

	it('turns deletes off when MCP is turned off', async () => {
		await run('toggleMcp', { enabled: 'false' }, { enabled: true, allow_delete: true });
		expect(updateUserSettings).toHaveBeenCalledWith('u_1', {
			mcp: { enabled: false, allow_delete: false }
		});
	});

	it('refuses to turn deletes on while MCP is off', async () => {
		const res = (await run('toggleMcpDelete', { allow_delete: 'true' }, { enabled: false })) as {
			status: number;
		};
		expect(res.status).toBe(400);
		expect(updateUserSettings).not.toHaveBeenCalled();
	});

	it('turns deletes on while MCP is on', async () => {
		await run('toggleMcpDelete', { allow_delete: 'true' }, { enabled: true });
		expect(updateUserSettings).toHaveBeenCalledWith('u_1', {
			mcp: { enabled: true, allow_delete: true }
		});
	});

	it('sets MCP access on an owned key and returns 404 for another key', async () => {
		await run('setKeyMcp', { key_id: 'k_1', mcp: 'false' });
		expect(setApiKeyMcp).toHaveBeenCalledWith('u_1', 'k_1', false);
		expect(
			((await run('setKeyMcp', { key_id: 'k_other', mcp: 'true' })) as { status: number }).status
		).toBe(404);
	});

	it('returns 404 for every MCP action when MCP_ENABLED is false', async () => {
		process.env.MCP_ENABLED = 'false';
		for (const action of ['toggleMcp', 'toggleMcpDelete', 'setKeyMcp'] as const) {
			await expect(run(action, {}, { enabled: true })).rejects.toMatchObject({ status: 404 });
		}
		expect(updateUserSettings).not.toHaveBeenCalled();
	});
});
