import type { RequestHandler } from '@sveltejs/kit';
import { buildLlmsTxt } from '#lib/mcp/llms.js';
import { mcpEnabled } from '#lib/mcp/config.js';
import { appOrigin } from '#lib/auth/oidc.js';

export const GET: RequestHandler = ({ url }) => {
	if (!mcpEnabled()) return new Response('Not found', { status: 404 });
	return new Response(buildLlmsTxt(appOrigin(url)), {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			'Cache-Control': 'private, max-age=3600'
		}
	});
};
