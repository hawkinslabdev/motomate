import { getOidcConfig } from '#lib/auth/oidc.js';

export const mcpEnabled = () => process.env.MCP_ENABLED !== 'false';

export const mcpOidcEnabled = () =>
	mcpEnabled() && process.env.MCP_OIDC === 'true' && getOidcConfig() !== null;

export const publicOrigin = (url: URL, appUrl?: string) => appUrl?.replace(/\/$/, '') || url.origin;

export const resourceMetadataUrl = (origin: string) =>
	`${origin}/.well-known/oauth-protected-resource/api/mcp`;

export function mcpUnauthorized(origin: string): Response {
	return Response.json(
		{
			error: 'Send an API key or an access token in the Authorization header.',
			code: 'UNAUTHORIZED'
		},
		{
			status: 401,
			headers: mcpOidcEnabled()
				? { 'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl(origin)}"` }
				: {}
		}
	);
}
