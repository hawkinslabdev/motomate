import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	listApiKeys,
	createApiKey,
	revokeApiKey,
	rotateApiKey,
	restoreApiKey,
	deleteApiKey,
	setApiKeyMcp
} from '#lib/db/repositories/api-keys.js';
import { updateUserSettings } from '#lib/db/repositories/users.js';
import { CreateApiKeySchema } from '#lib/validators/schemas.js';
import { getOidcConfig } from '#lib/auth/oidc.js';
import { mcpEnabled, mcpOidcEnabled } from '#lib/mcp/config.js';

const flag = (formData: FormData, name: string) => formData.get(name) === 'true';

export const load: PageServerLoad = async ({ locals }) => {
	const keys = await listApiKeys(locals.user!.id);
	return {
		keys,
		locale: locals.user!.settings.locale ?? 'en',
		mcpAvailable: mcpEnabled(),
		mcp: locals.user!.settings.mcp ?? { enabled: false },
		mcpOidc:
			mcpOidcEnabled() && locals.user!.settings.oidc_sub ? (getOidcConfig()?.name ?? null) : null
	};
};

export const actions: Actions = {
	createApiKey: async ({ request, locals }) => {
		const formData = await request.formData();
		const raw = Object.fromEntries(formData);

		const parsed = CreateApiKeySchema.safeParse({
			name: raw.name,
			scope: raw.scope,
			mcp: raw.mcp === 'on',
			expires_duration_days: raw.expires_duration_days || undefined
		});

		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid input' });
		}

		try {
			const { plaintext } = await createApiKey(
				locals.user!.id,
				parsed.data.name,
				parsed.data.scope,
				parsed.data.expires_duration_days,
				parsed.data.mcp
			);
			return { created: true, newToken: plaintext };
		} catch (err: unknown) {
			const code = (err as { code?: string })?.code;
			if (code === 'SQLITE_CONSTRAINT_UNIQUE') {
				return fail(400, { errorKey: 'settings.developer.apiKeys.errorNameTaken' });
			}
			const message = err instanceof Error ? err.message : 'Failed to create key';
			return fail(400, { error: message });
		}
	},

	revokeApiKey: async ({ request, locals }) => {
		const formData = await request.formData();
		const keyId = String(formData.get('key_id') ?? '');
		if (!keyId) return fail(400, { error: 'Missing key ID' });

		const ok = await revokeApiKey(locals.user!.id, keyId);
		if (!ok) return fail(404, { error: 'Key not found' });
		return { revoked: true };
	},

	rotateApiKey: async ({ request, locals }) => {
		const formData = await request.formData();
		const keyId = String(formData.get('key_id') ?? '');
		if (!keyId) return fail(400, { error: 'Missing key ID' });

		const result = await rotateApiKey(locals.user!.id, keyId);
		if (!result) return fail(404, { error: 'Key not found' });
		return { rotated: true, newToken: result.plaintext };
	},

	restoreApiKey: async ({ request, locals }) => {
		const formData = await request.formData();
		const keyId = String(formData.get('key_id') ?? '');
		if (!keyId) return fail(400, { error: 'Missing key ID' });

		try {
			const ok = await restoreApiKey(locals.user!.id, keyId);
			if (!ok) return fail(404, { error: 'Key not found' });
		} catch (err: unknown) {
			if ((err as { code?: string })?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
				return fail(400, { errorKey: 'settings.developer.apiKeys.errorNameTaken' });
			}
			return fail(400, { error: err instanceof Error ? err.message : 'Failed to restore key' });
		}
		return { restored: true };
	},

	deleteApiKey: async ({ request, locals }) => {
		const formData = await request.formData();
		const keyId = String(formData.get('key_id') ?? '');
		if (!keyId) return fail(400, { error: 'Missing key ID' });

		const ok = await deleteApiKey(locals.user!.id, keyId);
		if (!ok) return fail(404, { error: 'Key not found' });
		return { deleted: true };
	},

	toggleMcp: async ({ request, locals }) => {
		if (!mcpEnabled()) error(404);
		const enabled = flag(await request.formData(), 'enabled');
		const current = locals.user!.settings.mcp;
		await updateUserSettings(locals.user!.id, {
			mcp: { enabled, allow_delete: enabled ? (current?.allow_delete ?? false) : false }
		});
		return { mcpSaved: true };
	},

	toggleMcpDelete: async ({ request, locals }) => {
		if (!mcpEnabled()) error(404);
		const current = locals.user!.settings.mcp;
		if (!current?.enabled) return fail(400, { error: 'MCP is off' });
		await updateUserSettings(locals.user!.id, {
			mcp: { enabled: true, allow_delete: flag(await request.formData(), 'allow_delete') }
		});
		return { mcpSaved: true };
	},

	setKeyMcp: async ({ request, locals }) => {
		if (!mcpEnabled()) error(404);
		const formData = await request.formData();
		const keyId = String(formData.get('key_id') ?? '');
		if (!keyId) return fail(400, { error: 'Missing key ID' });
		const ok = await setApiKeyMcp(locals.user!.id, keyId, flag(formData, 'mcp'));
		if (!ok) return fail(404, { error: 'Key not found' });
		return { mcpSaved: true };
	}
};
