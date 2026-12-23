import { redirect } from '@sveltejs/kit';
import { lucia } from '#lib/auth/index.js';
import { verifyMagicLinkToken } from '#lib/auth/magic-link.js';
import { getUserById, updateUserSettings } from '#lib/db/repositories/users.js';
import { reauthWindow } from '#lib/auth/reauth.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies }) => {
	// No rate limit: the token is 256 random bits, and a shared proxy address would let junk requests block every sign-in link.
	const token = url.searchParams.get('token') ?? '';
	const userId = token ? await verifyMagicLinkToken(token) : null;
	const user = userId ? await getUserById(userId) : null;

	if (!userId || !user) {
		return { verified: false, errorKey: 'auth.magicLink.invalid' };
	}

	const session = await lucia.createSession(userId, {});
	await updateUserSettings(userId, reauthWindow(session.id));
	const cookie = lucia.createSessionCookie(session.id);
	cookies.set(cookie.name, cookie.value, { path: '/', ...cookie.attributes });

	redirect(302, user.onboarding_done ? '/dashboard' : '/onboarding');
};
