import type { RequestHandler } from './$types';
import { getUserById } from '#lib/db/repositories/users.js';
import { decryptSecret } from '#lib/server/secrets.js';

const TEST_TITLE = 'MotoMate test notification';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

	const displayName = locals.user.settings?.display_name;
	const TEST_BODY = displayName
		? `Hi ${displayName}, this is a test from your notification settings.`
		: 'This is a test from your notification settings.';

	const body = (await request.json()) as {
		channel: string;
		webhookUrl?: string;
		webhookAuthHeader?: string;
		haWebhookUrl?: string;
	};
	const { channel } = body;
	const channels = (await getUserById(locals.user.id))?.settings?.notification_channels ?? {};

	try {
		switch (channel) {
			case 'push': {
				const { dispatchPush } = await import('#lib/workflow/channels/push.js');
				await dispatchPush(locals.user.id, TEST_TITLE, TEST_BODY);
				break;
			}
			case 'email': {
				const { dispatchEmail, isEmailConfirmed } = await import('#lib/workflow/channels/email.js');
				if (!isEmailConfirmed(channels.email)) {
					return Response.json({
						ok: false,
						errorKey: 'settings.notifications.channels.email.unconfirmed'
					});
				}
				await dispatchEmail(channels.email!.address!, TEST_TITLE, TEST_BODY);
				break;
			}
			case 'webhook': {
				const url = body.webhookUrl || channels.webhook?.url;
				if (!url) return Response.json({ ok: false, error: 'No webhook URL configured' });
				// The stored header is sent to the saved URL.
				const authHeader =
					body.webhookAuthHeader ||
					(url === channels.webhook?.url ? decryptSecret(channels.webhook.auth_header) : '');
				const { dispatchWebhook } = await import('#lib/workflow/channels/webhook.js');
				await dispatchWebhook(url, authHeader, TEST_TITLE, TEST_BODY, '', {});
				break;
			}
			case 'home_assistant': {
				const webhookUrl = body.haWebhookUrl || channels.home_assistant?.webhook_url;
				if (!webhookUrl)
					return Response.json({ ok: false, error: 'No Home Assistant webhook URL configured' });
				const { dispatchHomeAssistant } = await import('#lib/workflow/channels/home_assistant.js');
				await dispatchHomeAssistant(webhookUrl, TEST_TITLE, TEST_BODY, '', {});
				break;
			}
			default:
				return Response.json({ ok: false, error: 'Unknown channel' });
		}
		return Response.json({ ok: true });
	} catch (e) {
		const cause = e instanceof Error ? (e.cause as { code?: string } | undefined)?.code : undefined;
		const msg =
			e instanceof Error ? (cause ? `${e.message} (${cause})` : e.message) : 'Unknown error';
		return Response.json({ ok: false, error: msg });
	}
};
