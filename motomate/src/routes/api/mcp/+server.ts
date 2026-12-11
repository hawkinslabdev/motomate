import type { RequestHandler } from '@sveltejs/kit';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { PUBLIC_APP_URL, PUBLIC_DEMO_ENABLED } from '$app/env/public';
import { apiError } from '#lib/api/response.js';
import { createServer } from '#lib/mcp/server.js';
import { buildLlmsFullTxt, instructions } from '#lib/mcp/llms.js';
import { mcpEnabled, mcpUnauthorized, publicOrigin } from '#lib/mcp/config.js';

const MAX_BODY = 1024 * 1024;

export const POST: RequestHandler = async ({ locals, request, fetch, url }) => {
	if (!mcpEnabled()) return apiError('Not found', 'NOT_FOUND', 404);
	if (!locals.isApiKeyAuth || !locals.user)
		return mcpUnauthorized(publicOrigin(url, PUBLIC_APP_URL));
	if (PUBLIC_DEMO_ENABLED === 'true') {
		return apiError('MCP is not available in demo mode.', 'MCP_DEMO', 403);
	}
	const mcp = locals.user.settings?.mcp;
	if (mcp?.enabled !== true) {
		return apiError(
			'MCP is off for this account. Turn it on in Settings > Developer.',
			'MCP_DISABLED',
			403
		);
	}
	if (locals.apiKeyMcp !== true) {
		return apiError(
			'This API key has no MCP access. Turn it on in Settings > Developer.',
			'MCP_KEY_DISABLED',
			403
		);
	}

	const origin = publicOrigin(url, PUBLIC_APP_URL);
	const user = locals.user;
	const handler = createMcpHandler(
		() =>
			createServer({
				fetch,
				userId: user.id,
				keyId: locals.apiKeyId!,
				scope: locals.apiKeyScope ?? 'read',
				allowDelete: mcp.allow_delete === true,
				currency: user.settings?.currency ?? 'EUR',
				locale: user.settings?.locale ?? 'en',
				timezone: user.timezone ?? 'UTC',
				instructions,
				guide: () => buildLlmsFullTxt(origin)
			}),
		{ maxRequestBodySize: MAX_BODY }
	);
	return handler.fetch(request);
};

const notAllowed: RequestHandler = () =>
	mcpEnabled()
		? new Response(null, { status: 405, headers: { Allow: 'POST' } })
		: apiError('Not found', 'NOT_FOUND', 404);

export const GET = notAllowed;
export const DELETE = notAllowed;
