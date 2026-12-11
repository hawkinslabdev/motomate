import type { RequestHandler } from '@sveltejs/kit';
import { appOrigin, discoverOidc, getOidcConfig } from '#lib/auth/oidc.js';
import { mcpOidcEnabled } from '#lib/mcp/config.js';

export const GET: RequestHandler = async ({ params, url }) => {
	const config = getOidcConfig();
	if (!mcpOidcEnabled() || !config || !['', 'api/mcp'].includes(params.rest ?? '')) {
		return new Response('Not found', { status: 404 });
	}
	const discovery = await discoverOidc(config.issuer);
	return Response.json(
		{
			resource: `${appOrigin(url)}/api/mcp`,
			resource_name: 'MotoMate',
			authorization_servers: [discovery.issuer],
			scopes_supported: config.scopes.split(/\s+/).filter(Boolean),
			bearer_methods_supported: ['header']
		},
		{ headers: { 'Cache-Control': 'private, max-age=3600' } }
	);
};
