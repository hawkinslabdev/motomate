import { error } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';
import { db } from '#lib/db/index.js';
import { push_subscriptions } from '#lib/db/schema.js';
import { generateId } from '#lib/utils/id.js';
import { and, eq } from 'drizzle-orm';
import { getUserById, updateUserSettings } from '#lib/db/repositories/users.js';
import { PushSubscriptionSchema } from '#lib/validators/schemas.js';
import { assertSafeUrl } from '#lib/server/url-guard.js';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401);
	const parsed = PushSubscriptionSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) error(400, 'Invalid subscription');
	const sub = parsed.data;
	await assertSafeUrl(sub.endpoint).catch(() => error(400, 'Invalid subscription'));

	const existing = await db.query.push_subscriptions.findFirst({
		where: eq(push_subscriptions.endpoint, sub.endpoint)
	});
	if (existing && existing.user_id !== locals.user.id) error(409, 'Endpoint already registered');
	await db
		.delete(push_subscriptions)
		.where(
			and(
				eq(push_subscriptions.endpoint, sub.endpoint),
				eq(push_subscriptions.user_id, locals.user.id)
			)
		);
	await db.insert(push_subscriptions).values({
		id: generateId(),
		user_id: locals.user.id,
		endpoint: sub.endpoint,
		keys: sub.keys
	});

	const channels = (await getUserById(locals.user.id))?.settings?.notification_channels ?? {};
	if (!channels.push?.enabled) {
		await updateUserSettings(locals.user.id, {
			notification_channels: { ...channels, push: { enabled: true } }
		});
	}

	return Response.json({ ok: true });
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401);
	const { endpoint } = await request.json();
	// Scoped: unsubscribing must not be able to silence another account's device.
	await db
		.delete(push_subscriptions)
		.where(
			and(eq(push_subscriptions.endpoint, endpoint), eq(push_subscriptions.user_id, locals.user.id))
		);
	return Response.json({ ok: true });
};
