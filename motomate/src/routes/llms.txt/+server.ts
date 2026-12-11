import type { RequestHandler } from '@sveltejs/kit';
import { PUBLIC_APP_URL } from '$app/env/public';
import { buildLlmsTxt } from '#lib/mcp/llms.js';
import { mcpEnabled, publicOrigin } from '#lib/mcp/config.js';

export const GET: RequestHandler = ({ url }) => {
	if (!mcpEnabled()) return new Response('Not found', { status: 404 });
	return new Response(buildLlmsTxt(publicOrigin(url, PUBLIC_APP_URL)), {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
};
