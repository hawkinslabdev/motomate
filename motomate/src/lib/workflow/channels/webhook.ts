import { safeFetch } from '#lib/server/url-guard.js';

export async function dispatchWebhook(
	url: string,
	authHeader: string | undefined,
	title: string,
	body: string,
	vehicleName: string,
	vars: Record<string, string | number>
): Promise<void> {
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (authHeader) headers['Authorization'] = authHeader;

	const res = await safeFetch(url, {
		method: 'POST',
		headers,
		body: JSON.stringify({
			event: 'motomate_notification',
			title,
			body,
			vehicle_name: vehicleName,
			timestamp: new Date().toISOString(),
			data: vars
		}),
		signal: AbortSignal.timeout(5000)
	});
	if (!res.ok) throw new Error(`Webhook responded with HTTP ${res.status}`);
}
