import { error } from '@sveltejs/kit';
import { stringify } from 'devalue';
import { locales } from '#lib/i18n/locales.js';
import { installConsoleFormat } from '../console-format.js';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { adapter, lucia } from '#lib/auth/index.js';
import { SESSION_SCOPE_COOKIE, slidingSessionExpiry } from '#lib/utils/session.js';
import {
	appearanceAttrs,
	mergeAppearance,
	parseAppearance,
	type Appearance
} from '#lib/utils/appearance.js';
import { AUTH_SECRET } from '$app/env/private';
import { PUBLIC_APP_URL, PUBLIC_DEMO_ENABLED } from '$app/env/public';
import { initScheduler } from '#lib/server/scheduler.js';
import { findUserByApiKey, updateKeyLastUsed } from '#lib/db/repositories/api-keys.js';
import { redactCredentials } from '#lib/server/secrets.js';
import { rateLimit } from '#lib/auth/rate-limit.js';
import { getVehicleById } from '#lib/db/repositories/vehicles.js';
import { getUserByOidcSub } from '#lib/db/repositories/users.js';
import { mcpEnabled, mcpOidcEnabled, mcpUnauthorized } from '#lib/mcp/config.js';
import { appOrigin } from '#lib/auth/oidc.js';
import { verifyAccessToken } from '#lib/mcp/oidc.js';

installConsoleFormat();

if (!AUTH_SECRET) {
	throw new Error(
		'[MotoMate] AUTH_SECRET is not set. Set a random secret (min 32 chars) in your .env file before starting the server.'
	);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const RATE_LIMITS: Record<string, { max: number; windowMs: number }> = {
	'/api/export': { max: 5, windowMs: 15 * 60_000 },
	'/api/v1/me/download': { max: 20, windowMs: 15 * 60_000 },
	'/api/push/subscribe': { max: 20, windowMs: 15 * 60_000 },
	'/api/notifications/test': { max: 5, windowMs: 15 * 60_000 },
	'/api/mcp': { max: 600, windowMs: 60_000 }
};

function checkRateLimit(pathname: string, userId: string): Response | null {
	const limit = RATE_LIMITS[pathname];
	if (!limit) return null;
	if (rateLimit(`${pathname}:${userId}`, limit.max, limit.windowMs)) return null;
	return Response.json({ error: 'Too many attempts', code: 'RATE_LIMITED' }, { status: 429 });
}

// Signs file URLs and export tokens, keys ALTCHA, and derives the integration-credential key.
const PLACEHOLDER_SECRETS = new Set([
	'change-me-in-production-min-32-chars',
	'change-me-in-production',
	'changeme',
	'secret'
]);

const SECRET_IS_PLACEHOLDER = PLACEHOLDER_SECRETS.has(AUTH_SECRET);
const SECRET_IS_SHORT = AUTH_SECRET.length < 32;
const WEAK_SECRET_MESSAGE =
	'AUTH_SECRET uses an insecure default or is under 32 characters, risking forged downloads and token exports. Update it via `openssl rand -hex 32` (note: this clears stored S3 and paperless credentials; re-add them in Settings).';

if (SECRET_IS_PLACEHOLDER) {
	console.error(`[MotoMate] ${WEAK_SECRET_MESSAGE}`);
	process.exit(1);
}

initScheduler();

let _secretChecked = false;

// Fatal on a fresh install, warning on an existing one: an upgrade must never stop a live deployment booting.
async function checkSecret(): Promise<void> {
	_secretChecked = true;
	if (!SECRET_IS_SHORT) return;
	const { hasAnyUser } = await import('#lib/db/repositories/users.js');
	if (await hasAnyUser()) {
		console.warn(`[MotoMate] WARNING: ${WEAK_SECRET_MESSAGE}`);
		return;
	}
	console.error(`[MotoMate] ${WEAK_SECRET_MESSAGE}`);
	process.exit(1);
}

let _demoSeeded = false;

function hostnameOf(value: string): string | null {
	try {
		return new URL(value.includes('://') ? value : `http://${value}`).hostname;
	} catch {
		return null;
	}
}

// Validates mutations against hostnames this deployment serves (ignoring protocol for TLS proxies); rejects requests missing origin
export function isOriginTrusted(
	origin: string | null,
	referer: string | null,
	url: string
): boolean {
	const claimed =
		origin && origin !== 'null' && origin !== 'undefined' ? origin : (referer ?? null);

	if (!claimed) return false;

	const claimedHost = hostnameOf(claimed);
	if (!claimedHost) return false;

	return [url, ...(process.env.PUBLIC_APP_ORIGINS ?? '').split(',')]
		.filter((candidate) => candidate.trim())
		.some((candidate) => hostnameOf(candidate) === claimedHost);
}

function buildCorsHeaders(requestOrigin: string | null): Record<string, string> {
	const configuredOrigins = process.env.PUBLIC_APP_ORIGINS
		? process.env.PUBLIC_APP_ORIGINS.split(',')
		: [];
	const appUrl = PUBLIC_APP_URL ?? '';
	const appOrigins: string[] = [];
	if (appUrl) {
		try {
			appOrigins.push(new URL(appUrl).origin);
		} catch {
			// ignore
		}
	}
	const allOrigins = [...configuredOrigins, ...appOrigins];

	let allowedOrigin: string | null = null;
	if (requestOrigin) {
		for (const trusted of allOrigins) {
			try {
				const trustedUrl = new URL(trusted.includes('://') ? trusted : `http://${trusted}`);
				if (new URL(requestOrigin).hostname === trustedUrl.hostname) {
					allowedOrigin = requestOrigin;
					break;
				}
			} catch {
				// skip
			}
		}
	}
	if (!allowedOrigin) {
		allowedOrigin = allOrigins.length === 0 ? '*' : null;
	}

	const headers: Record<string, string> = {
		'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
		'Access-Control-Allow-Headers': 'Content-Type, Authorization',
		'Access-Control-Max-Age': '86400'
	};
	if (allowedOrigin) {
		headers['Access-Control-Allow-Origin'] = allowedOrigin;
		if (allowedOrigin !== '*') headers['Access-Control-Allow-Credentials'] = 'true';
	}
	return headers;
}

// Accept OIDC access tokens on /api/mcp and its in-process v1 calls.
function acceptsOidcToken(event: Parameters<Handle>[0]['event']): boolean {
	const { pathname } = event.url;
	if (pathname !== '/api/mcp' && !(event.isSubRequest && pathname.startsWith('/api/v1/'))) {
		return false;
	}
	return mcpOidcEnabled();
}

async function findUserByOidcToken(token: string, url: URL) {
	const sub = await verifyAccessToken(token, `${appOrigin(url)}/api/mcp`).catch((e) => {
		console.warn('[mcp] OIDC token check failed', e);
		return null;
	});
	const user = sub ? await getUserByOidcSub(sub) : undefined;
	if (!user) return null;
	return { user, keyId: `oidc:${user.id}`, scope: 'read_write' as const, mcp: true };
}

const PUBLIC_ROUTES = [
	'/(app)/auth/logout',
	'/api/altcha',
	'/api/download/[token]',
	'/api/spec',
	'/llms.txt',
	'/llms-full.txt',
	'/.well-known/oauth-protected-resource/[...rest]'
];

function isPublicRoute(routeId: string | null): boolean {
	return (
		routeId === null ||
		routeId === '/' ||
		routeId.startsWith('/(auth)') ||
		PUBLIC_ROUTES.includes(routeId)
	);
}

const VEHICLE_ROUTE = /^\/(?:\(app\)|api)\/vehicles\/\[id\](?:\/|$)/;

function isVehicleScopedRoute(routeId: string | null): boolean {
	return routeId !== null && VEHICLE_ROUTE.test(routeId);
}

function denyAnonymous(event: Parameters<Handle>[0]['event']): Response | null {
	if (event.locals.user || isPublicRoute(event.route.id)) return null;
	if (event.url.pathname.startsWith('/api/')) {
		return Response.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });
	}
	if (SAFE_METHODS.has(event.request.method)) {
		return new Response(null, { status: 303, headers: { Location: '/login' } });
	}
	return new Response('Unauthorized', { status: 401 });
}

function withThemeAttrs(html: string, theme: string | undefined, appearance: Appearance): string {
	const attrs =
		(theme === 'light' || theme === 'dark' ? `data-theme="${theme}" ` : '') +
		appearanceAttrs(appearance);
	return attrs ? html.replace('<html ', `<html ${attrs}`) : html;
}

export const handle: Handle = async ({ event, resolve }) => {
	if (!_secretChecked) await checkSecret();

	if (!_demoSeeded && PUBLIC_DEMO_ENABLED === 'true') {
		_demoSeeded = true;
		const { seedDemo } = await import('#lib/db/demo-seed.js');
		await seedDemo();
	}

	if (event.request.method === 'OPTIONS') {
		return new Response(null, {
			status: 204,
			headers: buildCorsHeaders(event.request.headers.get('origin'))
		});
	}

	// keys skip csrf
	const authHeader = event.request.headers.get('authorization');
	const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
	if (
		event.url.pathname === '/api/mcp' &&
		mcpEnabled() &&
		!bearer?.startsWith('mm_') &&
		!(bearer && mcpOidcEnabled())
	) {
		return mcpUnauthorized(appOrigin(event.url));
	}
	if (authHeader?.startsWith('Bearer ') && event.url.pathname.startsWith('/api/')) {
		const token = authHeader.slice(7).trim();
		const isApiKey = token.startsWith('mm_');
		if (isApiKey || acceptsOidcToken(event)) {
			const result = isApiKey
				? await findUserByApiKey(token)
				: await findUserByOidcToken(token, event.url);
			if (result) {
				// Read keys never mutate. MCP registers tools by scope.
				if (
					result.scope === 'read' &&
					!SAFE_METHODS.has(event.request.method) &&
					event.url.pathname !== '/api/mcp'
				) {
					return Response.json(
						{ error: 'Forbidden: read-only key', code: 'FORBIDDEN' },
						{ status: 403, headers: { 'Access-Control-Allow-Origin': '*' } }
					);
				}
				event.locals.user = redactCredentials(result.user);
				event.locals.isApiKeyAuth = true;
				event.locals.apiKeyId = result.keyId;
				event.locals.apiKeyScope = result.scope;
				event.locals.apiKeyMcp = result.mcp;
				if (isApiKey) await updateKeyLastUsed(result.keyId).catch(() => {});
			}
			// skiip Lucia session validation entirely when Bearer header is present
			event.locals.session = null;

			if (event.locals.user) {
				const limited = checkRateLimit(event.url.pathname, event.locals.user.id);
				if (limited) return limited;
			}

			const response = await resolve(event, {
				transformPageChunk({ html }) {
					const settings = (event.locals.user as any)?.settings;
					return withThemeAttrs(html, settings?.theme, mergeAppearance(settings?.appearance));
				}
			});

			// Handles preflight OPTIONS requests and sets required CORS headers for Bearer token auth
			if (event.url.pathname.startsWith('/api/v1/')) {
				response.headers.set('Access-Control-Allow-Origin', '*');
				response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
				response.headers.set(
					'Access-Control-Allow-Methods',
					'GET, POST, PUT, PATCH, DELETE, OPTIONS'
				);
				response.headers.delete('Access-Control-Allow-Credentials');

				if (event.request.method === 'OPTIONS') {
					return new Response(null, { status: 204, headers: response.headers });
				}
			}
			return response;
		}
	}

	if (
		PUBLIC_DEMO_ENABLED === 'true' &&
		event.request.method !== 'GET' &&
		event.request.method !== 'HEAD' &&
		!event.url.pathname.startsWith('/login') &&
		!event.url.pathname.startsWith('/register') &&
		!event.url.pathname.startsWith('/magic-link') &&
		!event.url.pathname.startsWith('/api/v1/') &&
		event.url.pathname !== '/auth/logout'
	) {
		const locale = (event.locals.user?.settings?.locale ?? 'en') as keyof typeof locales;
		const error = (locales[locale] ?? locales.en).common.demoDisabled;
		if (event.request.headers.get('x-sveltekit-action') === 'true') {
			return Response.json({ type: 'failure', status: 403, data: stringify({ error }) });
		}
		if (!event.request.headers.get('accept')?.includes('text/html')) {
			return Response.json({ ok: false, error }, { status: 403 });
		}
		return new Response(null, { status: 303, headers: { Location: event.url.pathname } });
	}

	if (event.request.method !== 'GET' && event.request.method !== 'HEAD') {
		const origin = event.request.headers.get('origin');
		const referer = event.request.headers.get('referer');

		if (!isOriginTrusted(origin, referer, event.request.url)) {
			return new Response('Forbidden, origin not trusted', { status: 403 });
		}
	}

	const sessionId = event.cookies.get(lucia.sessionCookieName);

	if (!sessionId) {
		event.locals.user = null;
		event.locals.session = null;
		const denied = denyAnonymous(event);
		if (denied) return denied;
		return resolve(event, {
			transformPageChunk({ html }) {
				return withThemeAttrs(
					html,
					event.cookies.get('theme'),
					parseAppearance(event.cookies.get('appearance'))
				);
			}
		});
	}

	const { session, user } = await lucia.validateSession(sessionId);

	const slidTo = session
		? slidingSessionExpiry(session.expiresAt, user?.settings?.session_days ?? 30)
		: null;
	if (session && slidTo) await adapter.updateSessionExpiration(session.id, slidTo);
	if (session && (session.fresh || slidTo)) {
		const sessionCookie = lucia.createSessionCookie(session.id);
		const browserOnly = event.cookies.get(SESSION_SCOPE_COOKIE) === 'browser';
		event.cookies.set(sessionCookie.name, sessionCookie.value, {
			path: '/',
			...sessionCookie.attributes,
			maxAge: undefined,
			expires: browserOnly ? undefined : (slidTo ?? session.expiresAt)
		});
	}

	if (!session) {
		const blankCookie = lucia.createBlankSessionCookie();
		event.cookies.set(blankCookie.name, blankCookie.value, {
			path: '/',
			...blankCookie.attributes
		});
	}

	event.locals.user = user ? redactCredentials(user) : user;
	event.locals.session = session;

	const denied = denyAnonymous(event);
	if (denied) return denied;

	if (event.locals.user) {
		const limited = checkRateLimit(event.url.pathname, event.locals.user.id);
		if (limited) return limited;

		if (isVehicleScopedRoute(event.route.id) && event.params.id) {
			if (!(await getVehicleById(event.params.id, event.locals.user.id))) {
				error(404, 'Vehicle not found');
			}
		}
	}

	const response = await resolve(event, {
		transformPageChunk({ html }) {
			const settings = (event.locals.user as any)?.settings;
			return withThemeAttrs(
				html,
				settings?.theme ?? event.cookies.get('theme'),
				mergeAppearance(
					settings?.appearance ?? parseAppearance(event.cookies.get('appearance')),
					parseAppearance(event.cookies.get('appearance'))
				)
			);
		}
	});

	const corsHeaders = buildCorsHeaders(event.request.headers.get('origin'));
	if (corsHeaders['Access-Control-Allow-Origin']) {
		response.headers.set('Access-Control-Allow-Origin', corsHeaders['Access-Control-Allow-Origin']);
	}
	if (corsHeaders['Access-Control-Allow-Credentials']) {
		response.headers.set(
			'Access-Control-Allow-Credentials',
			corsHeaders['Access-Control-Allow-Credentials']
		);
	}

	return response;
};

export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	const errorId = crypto.randomUUID().slice(0, 8);
	console.error(
		`[MotoMate] Error ${errorId} on ${event.request.method} ${event.route.id ?? event.url.pathname} (500)`,
		error instanceof Error ? (error.stack ?? error.message) : error
	);
	return { errorId };
};
