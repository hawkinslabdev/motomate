import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getUserById, updateUserSettings } from '#lib/db/repositories/users.js';
import { verifyEmailConfirmToken } from '#lib/workflow/channels/email.js';

export const GET: RequestHandler = async ({ url, locals }) => {
	const payload = verifyEmailConfirmToken(url.searchParams.get('token') ?? '');
	const user = payload && payload.uid === locals.user?.id ? await getUserById(payload.uid) : null;
	const channels = user?.settings?.notification_channels;
	const address = channels?.email?.address ?? '';

	if (!user || !channels?.email || address.toLowerCase() !== payload!.addr.toLowerCase()) {
		redirect(303, '/settings/notifications?confirmed=0');
	}

	await updateUserSettings(user.id, {
		notification_channels: {
			...channels,
			email: { ...channels.email, verified_address: address }
		}
	});
	redirect(303, '/settings/notifications?confirmed=1');
};
