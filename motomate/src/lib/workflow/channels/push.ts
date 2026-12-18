import { sendNotification, setVapidDetails } from 'web-push';
import { db } from '#lib/db/index.js';
import { push_subscriptions } from '#lib/db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getVapidConfig } from '#lib/server/vapid.js';
import { guardedHttpsAgent } from '#lib/server/url-guard.js';

export async function dispatchPush(
	userId: string,
	title: string,
	body: string,
	url?: string
): Promise<void> {
	const { publicKey, privateKey, subject } = getVapidConfig();
	setVapidDetails(subject, publicKey, privateKey);

	const subs = await db.query.push_subscriptions.findMany({
		where: eq(push_subscriptions.user_id, userId)
	});

	const payload = JSON.stringify({ title, body, url });

	await Promise.all(
		subs.map(async (sub) => {
			try {
				await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
					agent: guardedHttpsAgent
				});
			} catch (e) {
				// 404 and 410: the push service deleted the subscription.
				const status = (e as { statusCode?: number }).statusCode;
				if (status !== 404 && status !== 410) throw e;
				await db
					.delete(push_subscriptions)
					.where(and(eq(push_subscriptions.id, sub.id), eq(push_subscriptions.user_id, userId)));
			}
		})
	);
}
