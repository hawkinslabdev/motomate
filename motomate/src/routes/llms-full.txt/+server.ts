import type { RequestHandler } from '@sveltejs/kit';
import { buildLlmsFullTxt } from '#lib/mcp/llms.js';
import { mcpEnabled } from '#lib/mcp/config.js';
import { appOrigin } from '#lib/auth/oidc.js';

export const GET: RequestHandler = async ({ url }) => {
	if (!mcpEnabled()) return new Response('Not found', { status: 404 });
	return new Response(await buildLlmsFullTxt(appOrigin(url)), {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			'Cache-Control': 'private, max-age=3600'
		}
	});
};
