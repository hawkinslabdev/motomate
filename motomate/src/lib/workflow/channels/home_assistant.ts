import { safeFetch } from '#lib/server/url-guard.js';

export async function dispatchHomeAssistant(
	webhookUrl: string,
	title: string,
	body: string,
	vehicleName: string,
	vars: Record<string, string | number>
): Promise<void> {
	const res = await safeFetch(webhookUrl, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			title,
			message: body,
			vehicle_name: vehicleName,
			data: vars
		}),
		signal: AbortSignal.timeout(5000)
	});
	if (!res.ok) throw new Error(`Home Assistant responded with HTTP ${res.status}`);
}
