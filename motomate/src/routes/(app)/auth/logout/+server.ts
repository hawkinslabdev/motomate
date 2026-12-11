import { SESSION_SCOPE_COOKIE } from '#lib/utils/session.js';
import { lucia, isSecureCookie } from '#lib/auth/index.js';
import { endSessionUrl, oidcCookie } from '#lib/auth/oidc.js';
import { REAUTH_CLEARED, isReauthActive } from '#lib/auth/reauth.js';
import { updateUserSettings } from '#lib/db/repositories/users.js';
import type { RequestHandler } from '@sveltejs/kit';

export const POST: RequestHandler = async ({ locals, cookies, url }) => {
	const wasOidc = !!locals.user?.settings?.oidc_sub;
	const idTokenCookie = oidcCookie('id_token', isSecureCookie);
	const idToken = cookies.get(idTokenCookie);
	cookies.delete(idTokenCookie, { path: '/' });

	// spend window on logout
	if (locals.user && isReauthActive(locals.user.settings, locals.session?.id)) {
		await updateUserSettings(locals.user.id, REAUTH_CLEARED);
	}

	if (locals.session) {
		await lucia.invalidateSession(locals.session.id);
		const blank = lucia.createBlankSessionCookie();
		cookies.set(blank.name, blank.value, { path: '/', ...blank.attributes });
		cookies.delete(SESSION_SCOPE_COOKIE, { path: '/' });
	}

	const target = wasOidc ? await endSessionUrl(url, idToken) : null;
	return Response.json({ redirect: target ?? '/login' });
};
