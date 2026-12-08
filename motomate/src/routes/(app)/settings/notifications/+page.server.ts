import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	getNotifications,
	getNotificationsTotal,
	markAllRead,
	markRead
} from '#lib/workflow/channels/inapp.js';
import { getUserById, updateUserSettings } from '#lib/db/repositories/users.js';
import { NotificationChannelsSchema } from '#lib/validators/schemas.js';
import type { NotificationChannels } from '#lib/db/schema.js';
import { SMTP_HOST } from '$app/env/private';
import { getVapidConfig } from '#lib/server/vapid.js';
import { encryptSecret } from '#lib/server/secrets.js';
import { appOrigin } from '#lib/auth/oidc.js';
import { rateLimit } from '#lib/auth/rate-limit.js';
import { isEmailConfirmed, sendEmailConfirmation } from '#lib/workflow/channels/email.js';

const AUTH_HEADER_MAX = 500;

async function storedChannels(userId: string): Promise<NotificationChannels> {
	return (await getUserById(userId))?.settings?.notification_channels ?? {};
}

async function confirmAddress(userId: string, address: string, locale: string, url: URL) {
	if (!SMTP_HOST || !rateLimit(`notify-confirm:${userId}`, 5, 60 * 60_000)) return false;
	try {
		await sendEmailConfirmation(userId, address, locale, appOrigin(url));
		return true;
	} catch (e) {
		console.error(`[MotoMate] Confirmation email failed:`, e);
		return false;
	}
}

export const load: PageServerLoad = async ({ locals }) => {
	const [notifications, totalNotifications, stored] = await Promise.all([
		getNotifications(locals.user!.id, 5),
		getNotificationsTotal(locals.user!.id),
		storedChannels(locals.user!.id)
	]);
	return {
		notifications,
		totalNotifications,
		channels: (locals.user!.settings?.notification_channels ?? {}) as NotificationChannels,
		emailConfirmed: isEmailConfirmed(stored.email),
		webhookAuthSet: !!stored.webhook?.auth_header,
		vapidPublicKey: getVapidConfig().publicKey,
		smtpConfigured: !!SMTP_HOST
	};
};

export const actions: Actions = {
	markAllRead: async ({ locals }) => {
		await markAllRead(locals.user!.id);
		return { markedAll: true };
	},

	markRead: async ({ request, locals }) => {
		const data = await request.formData();
		const id = String(data.get('id') ?? '');
		if (!id) return fail(400, { error: 'Missing notification id' });
		await markRead(id, locals.user!.id);
		return { marked: true };
	},

	saveChannels: async ({ request, locals, url }) => {
		const data = await request.formData();
		const user = await getUserById(locals.user!.id);
		if (!user) return fail(401);
		const current = user.settings?.notification_channels ?? {};

		const address = String(data.get('email_address') ?? '').trim();
		const webhookUrl = String(data.get('webhook_url') ?? '').trim();
		const typedHeader = String(data.get('webhook_auth_header') ?? '').trim();
		const clearHeader = data.get('webhook_auth_clear') === 'true';
		const storedHeader = current.webhook?.auth_header ?? '';

		if (typedHeader.length > AUTH_HEADER_MAX) {
			return fail(400, { errorKey: 'settings.notifications.channels.webhook.authTooLong' });
		}
		// The stored header is sent to the saved URL. A changed URL requires the header again.
		if (!typedHeader && !clearHeader && storedHeader && webhookUrl !== current.webhook?.url) {
			return fail(400, { errorKey: 'settings.notifications.channels.webhook.authRequired' });
		}

		const lower = address.toLowerCase();
		const verified =
			lower === user.email.toLowerCase() ? address : (current.email?.verified_address ?? '');
		const addressChanged = lower !== (current.email?.address ?? '').toLowerCase();

		const raw = {
			push: { enabled: data.get('push_enabled') === 'true' },
			email: {
				enabled: data.get('email_enabled') === 'true',
				address,
				verified_address: verified
			},
			webhook: {
				enabled: data.get('webhook_enabled') === 'true',
				url: webhookUrl,
				auth_header: clearHeader ? '' : typedHeader ? encryptSecret(typedHeader) : storedHeader
			},
			home_assistant: {
				enabled: data.get('ha_enabled') === 'true',
				webhook_url: String(data.get('ha_webhook_url') ?? '')
			}
		};

		let channels;
		try {
			channels = NotificationChannelsSchema.parse(raw);
		} catch {
			return fail(400, { errorKey: 'settings.notifications.channels.invalid' });
		}

		await updateUserSettings(user.id, { notification_channels: channels });

		const confirmationSent =
			addressChanged && !!address && !isEmailConfirmed(channels?.email)
				? await confirmAddress(user.id, address, user.settings?.locale ?? 'en', url)
				: false;
		return { saved: true, confirmationSent };
	},

	resendConfirmation: async ({ locals, url }) => {
		const user = await getUserById(locals.user!.id);
		const email = user?.settings?.notification_channels?.email;
		if (!user || !email?.address || isEmailConfirmed(email)) return fail(400);
		const sent = await confirmAddress(user.id, email.address, user.settings?.locale ?? 'en', url);
		if (!sent)
			return fail(429, { errorKey: 'settings.notifications.channels.email.confirmFailed' });
		return { confirmationSent: true };
	}
};
