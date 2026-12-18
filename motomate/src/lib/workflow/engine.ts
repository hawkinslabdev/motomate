import { eq, and, isNull } from 'drizzle-orm';
import { db } from '#lib/db/index.js';
import {
	workflow_rules,
	users,
	active_trackers,
	vehicles,
	documents,
	odometer_logs
} from '#lib/db/schema.js';
import { renderTemplate } from './rules.js';
import { serverT } from '#lib/i18n/server.js';
import { recomputeTrackerStatuses } from '#lib/db/repositories/maintenance.js';
import type { RuleTrigger, RuleNotification, Vehicle } from '#lib/db/schema.js';
import {
	buildMaintenanceNotificationVars,
	evaluateDateTrigger,
	evaluateMaintenanceTrigger,
	normalizeWorkflowTrigger
} from './triggers.js';
import {
	parseFiredAtMap,
	cooldownKey,
	isQuietHour,
	localToday,
	activeCooldowns,
	isCalendarDay,
	daysUntilDate,
	documentCooldownTarget,
	odometerCooldownTarget,
	firedEntry,
	nextAllowedAt
} from './engine-utils.js';
import { formatLocale, formatNumber } from '#lib/utils/format.js';
import { decryptSecret } from '#lib/server/secrets.js';
import { isEmailConfirmed } from './channels/email.js';

type TriggerResult = {
	vars: Record<string, string | number>;
	trackerId?: string;
	trackerState?: Record<string, unknown>;
	trackerStatus?: string;
	trackerUpdatedAt?: string;
	cooldownTarget?: string;
	url?: string;
};

// Normalise old-format actions (array) or new-format (single object)
function normaliseActions(raw: unknown): RuleNotification {
	if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
		const r = raw as Record<string, unknown>;
		if (typeof r.title === 'string' && typeof r.body === 'string') {
			return { title: r.title, body: r.body };
		}
	}
	if (Array.isArray(raw)) {
		const inApp = raw.find((a: { channel: string }) => a.channel === 'in_app');
		const push = raw.find((a: { channel: string }) => a.channel === 'push');
		const source = inApp ?? push ?? raw[0];
		if (source && typeof source.title === 'string') {
			return { title: source.title, body: source.body ?? '' };
		}
	}
	return { title: 'Notification', body: '' };
}

async function dispatchNotification(
	notification: RuleNotification,
	userId: string,
	vehicleId: string | null,
	vars: Record<string, string | number>,
	url: string,
	episode?: string
): Promise<void> {
	const user = await db.query.users.findFirst({
		where: (u, { eq }) => eq(u.id, userId)
	});

	const locale = user?.settings?.locale ?? 'en';
	const numLocale = formatLocale(
		locale,
		user?.settings?.number_format ?? user?.settings?.detected_number_format
	);
	const shown = Object.fromEntries(
		Object.entries(vars).map(([k, v]) => [
			k,
			typeof v === 'number' ? formatNumber(v, numLocale) : v
		])
	);
	const title = renderTemplate(await serverT(notification.title, locale), shown);
	const body = renderTemplate(await serverT(notification.body, locale), shown);
	const channels = user?.settings?.notification_channels ?? {};
	const vehicleName = String(vars.vehicle_name ?? '');

	const tasks: Promise<void>[] = [];

	// In-app is always dispatched
	const { dispatchInApp } = await import('./channels/inapp.js');
	tasks.push(dispatchInApp(userId, vehicleId, title, body, url, episode));

	// Push
	if (channels.push?.enabled) {
		tasks.push(
			import('./channels/push.js').then(({ dispatchPush }) =>
				dispatchPush(userId, title, body, url)
			)
		);
	}

	// Email
	if (channels.email?.enabled && isEmailConfirmed(channels.email)) {
		tasks.push(
			import('./channels/email.js').then(({ dispatchEmail }) =>
				dispatchEmail(channels.email!.address!, title, body)
			)
		);
	}

	// Webhook
	if (channels.webhook?.enabled && channels.webhook.url) {
		tasks.push(
			import('./channels/webhook.js').then(({ dispatchWebhook }) =>
				dispatchWebhook(
					channels.webhook!.url!,
					decryptSecret(channels.webhook!.auth_header) || undefined,
					title,
					body,
					vehicleName,
					vars
				)
			)
		);
	}

	// Home Assistant
	if (channels.home_assistant?.enabled && channels.home_assistant.webhook_url) {
		tasks.push(
			import('./channels/home_assistant.js').then(({ dispatchHomeAssistant }) =>
				dispatchHomeAssistant(channels.home_assistant!.webhook_url!, title, body, vehicleName, vars)
			)
		);
	}

	for (const result of await Promise.allSettled(tasks)) {
		if (result.status === 'rejected')
			console.error('[workflow] notification dispatch failed', result.reason);
	}
}

export async function lastOdometerActivity(vehicle: Vehicle): Promise<string> {
	const latestLog = await db.query.odometer_logs.findFirst({
		where: and(eq(odometer_logs.vehicle_id, vehicle.id), eq(odometer_logs.kind, 'odometer')),
		orderBy: (o, { desc }) => [desc(o.recorded_at), desc(o.created_at)]
	});
	return latestLog?.recorded_at ?? vehicle.created_at;
}

// Returns one entry per matching target. today is midnight UTC of the user's local calendar date.
async function evalTrigger(
	trigger: RuleTrigger,
	vehicle: Vehicle,
	today: Date
): Promise<TriggerResult[]> {
	const normalizedTrigger = normalizeWorkflowTrigger(trigger);

	switch (normalizedTrigger.kind) {
		case 'no_odometer_update': {
			const lastActivity = await lastOdometerActivity(vehicle);
			const cutoff = new Date(Date.now() - normalizedTrigger.days * 86400000);
			const stale = new Date(lastActivity) < cutoff;
			if (!stale) return [];
			return [
				{
					cooldownTarget: odometerCooldownTarget(lastActivity),
					url: `/vehicles/${vehicle.id}?quick=odometer`,
					vars: { vehicle_name: vehicle.name, days: normalizedTrigger.days }
				}
			];
		}

		case 'calendar_date': {
			if (!isCalendarDay(today, normalizedTrigger.month, normalizedTrigger.day)) return [];
			return [{ vars: { vehicle_name: vehicle.name } }];
		}

		case 'document_expiring': {
			const docs = await db.query.documents.findMany({
				where: and(eq(documents.vehicle_id, vehicle.id))
			});
			const results: TriggerResult[] = [];
			for (const doc of docs) {
				if (!doc.expires_at) continue;
				const daysUntil = daysUntilDate(doc.expires_at, today);
				if (daysUntil >= 0 && daysUntil <= normalizedTrigger.daysBefore) {
					results.push({
						cooldownTarget: documentCooldownTarget(doc.id, doc.expires_at),
						url: `/vehicles/${vehicle.id}/documents?highlight=${doc.id}`,
						vars: {
							vehicle_name: vehicle.name,
							days_remaining: daysUntil,
							expiry_date: doc.expires_at,
							doc_name: doc.name
						}
					});
				}
			}
			return results;
		}

		case 'maintenance':
		case 'date': {
			const trackers = await db.query.active_trackers.findMany({
				where: eq(active_trackers.vehicle_id, vehicle.id),
				with: { template: true }
			});

			const results: TriggerResult[] = [];

			for (const tracker of trackers) {
				const tracker_name = tracker.template?.name ?? '';
				const base = {
					trackerId: tracker.id,
					url: `/vehicles/${vehicle.id}/maintenance?log=${tracker.id}#tracker-${tracker.id}`,
					trackerState: tracker.state as Record<string, unknown>,
					trackerStatus: tracker.status,
					trackerUpdatedAt: tracker.updated_at
				};

				if (normalizedTrigger.kind === 'maintenance') {
					const evaluation = evaluateMaintenanceTrigger(
						normalizedTrigger,
						vehicle,
						tracker,
						tracker.template
					);
					if (!evaluation?.matches) continue;
					results.push({
						...base,
						vars: buildMaintenanceNotificationVars(vehicle.name, evaluation, tracker.id)
					});
					continue;
				}

				if (tracker.next_due_at === null) continue;
				const evaluation = evaluateDateTrigger(normalizedTrigger, tracker.next_due_at, today);
				if (!evaluation.matches) continue;
				results.push({
					...base,
					vars: {
						vehicle_name: vehicle.name,
						tracker_name,
						due_date: tracker.next_due_at,
						measurement_basis: 'date',
						measurement_relation: evaluation.relation,
						days_remaining: evaluation.daysUntilDue,
						days_over: evaluation.daysOverdue
					}
				});
			}

			return results;
		}

		default:
			return [];
	}
}

// Main evaluator
// ponytail: in-process queue. Multi-process deployments require a DB lock.
let queue: Promise<unknown> = Promise.resolve();

export function runWorkflowChecks(userId?: string): Promise<{ evaluated: number; fired: number }> {
	const run = queue.then(() => runChecks(userId));
	queue = run.catch(() => {});
	return run;
}

async function runChecks(userId?: string): Promise<{ evaluated: number; fired: number }> {
	const rules = await db.query.workflow_rules.findMany({
		where: userId
			? and(eq(workflow_rules.user_id, userId), eq(workflow_rules.enabled, true))
			: eq(workflow_rules.enabled, true)
	});

	const vehicleList = await db.query.vehicles.findMany({
		where: userId
			? and(eq(vehicles.user_id, userId), isNull(vehicles.archived_at))
			: isNull(vehicles.archived_at)
	});

	// Scheduled runs only; skipped rules fire on the first run after quiet hours
	const quietWindow = process.env.NOTIFY_QUIET_HOURS ?? '22-8';
	const userList = await db.query.users.findMany({
		columns: { id: true, timezone: true },
		where: userId ? eq(users.id, userId) : undefined
	});
	const now = new Date();
	const quietUsers = new Set(
		userId ? [] : userList.filter((u) => isQuietHour(u.timezone, now, quietWindow)).map((u) => u.id)
	);
	const todayByUser = new Map(userList.map((u) => [u.id, localToday(u.timezone, now)]));

	for (const vehicle of vehicleList) {
		await recomputeTrackerStatuses(vehicle.id, vehicle.current_odometer);
	}

	let evaluated = 0;
	let fired = 0;

	for (const rule of rules) {
		if (quietUsers.has(rule.user_id)) continue;
		const scopedVehicles = vehicleList.filter(
			(v) => v.user_id === rule.user_id && (!rule.vehicle_id || v.id === rule.vehicle_id)
		);
		const excludedVehicleIds = new Set(rule.excluded_vehicle_ids);
		const ruleVehicles = scopedVehicles.filter((v) => !excludedVehicleIds.has(v.id));

		for (const vehicle of ruleVehicles) {
			evaluated++;
			const today = todayByUser.get(rule.user_id) ?? localToday('UTC', now);
			const results = await evalTrigger(rule.trigger, vehicle, today);

			for (const result of results) {
				if (result.trackerId) {
					const notifiedBy = (result.trackerState?.notified_by ?? {}) as Record<string, string>;
					if (notifiedBy[rule.id]) continue;
				} else {
					const entry = firedEntry(
						parseFiredAtMap(rule.last_triggered_at),
						vehicle.id,
						result.cooldownTarget
					);
					if (entry) {
						if (Date.now() < nextAllowedAt(rule.trigger, entry)) continue;
					}
				}

				fired++;
				const key = cooldownKey(vehicle.id, result.cooldownTarget);
				const notification = normaliseActions(rule.actions);
				await dispatchNotification(
					notification,
					rule.user_id,
					vehicle.id,
					result.vars,
					result.url ?? `/vehicles/${vehicle.id}`,
					result.trackerId ? undefined : `${rule.id}:${key}`
				);

				if (result.trackerId) {
					const currentState = result.trackerState ?? {};
					const currentNotifiedBy = (currentState.notified_by ?? {}) as Record<string, string>;
					await db
						.update(active_trackers)
						.set({
							state: {
								...currentState,
								notified_by: { ...currentNotifiedBy, [rule.id]: result.trackerStatus ?? 'fired' }
							},
							updated_at: new Date().toISOString()
						})
						.where(
							and(
								eq(active_trackers.id, result.trackerId),
								eq(active_trackers.updated_at, result.trackerUpdatedAt!)
							)
						);
				} else {
					const map = parseFiredAtMap(rule.last_triggered_at);
					const n = (firedEntry(map, vehicle.id, result.cooldownTarget)?.n ?? 0) + 1;
					const kept = activeCooldowns(rule.last_triggered_at, rule.trigger);
					if (result.cooldownTarget?.startsWith('odo:')) {
						for (const k of Object.keys(kept)) {
							if (k === vehicle.id || k.startsWith(`${vehicle.id}/odo:`)) delete kept[k];
						}
					}
					const updatedJson = JSON.stringify({
						...kept,
						[key]: { at: new Date().toISOString(), n }
					});
					rule.last_triggered_at = updatedJson;
					await db
						.update(workflow_rules)
						.set({ last_triggered_at: updatedJson })
						.where(eq(workflow_rules.id, rule.id));
				}
			}
		}
	}

	return { evaluated, fired };
}
