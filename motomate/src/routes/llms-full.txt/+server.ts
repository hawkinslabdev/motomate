import type { RequestHandler } from '@sveltejs/kit';
import { PUBLIC_APP_URL } from '$app/env/public';
import { buildLlmsFullTxt } from '#lib/mcp/llms.js';
import { mcpEnabled, publicOrigin } from '#lib/mcp/config.js';

export const GET: RequestHandler = async ({ url }) => {
	if (!mcpEnabled()) return new Response('Not found', { status: 404 });
	return new Response(await buildLlmsFullTxt(publicOrigin(url, PUBLIC_APP_URL)), {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
};
