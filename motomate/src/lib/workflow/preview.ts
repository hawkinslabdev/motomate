import { and, eq } from 'drizzle-orm';
import type { RuleTrigger } from '#lib/db/schema.js';
import { db } from '#lib/db/index.js';
import { documents } from '#lib/db/schema.js';
import { getVehiclesByUser } from '#lib/db/repositories/vehicles.js';
import { recomputeTrackerStatuses } from '#lib/db/repositories/maintenance.js';
import { type NextFireInfo, nextCalendarOccurrence } from '#lib/workflow/preview-core.js';
import {
	evaluateDateTrigger,
	evaluateMaintenanceTrigger,
	normalizeWorkflowTrigger
} from '#lib/workflow/triggers.js';
import {
	cooldownKey,
	daysUntilDate,
	documentCooldownTarget,
	firedEntry,
	isCalendarDay,
	localToday,
	nextAllowedAt,
	odometerCooldownTarget,
	parseFiredAtMap,
	type FiredEntry
} from '#lib/workflow/engine-utils.js';
import { lastOdometerActivity } from '#lib/workflow/engine.js';

const DAY_MS = 86_400_000;

// Ready if one due target is out of cooldown; otherwise the earliest cooldown end.
function dueTargetsInfo(
	entries: (FiredEntry | undefined)[],
	trigger: RuleTrigger,
	now: number
): NextFireInfo | null {
	if (entries.length === 0) return null;
	const ends = entries.map((entry) => (entry ? nextAllowedAt(trigger, entry) : 0));
	if (ends.some((end) => end <= now)) return { kind: 'ready' };
	return { kind: 'cooldown', until: new Date(Math.min(...ends)).toISOString() };
}

export async function computeNextFireInfo(
	rule: {
		id: string;
		vehicle_id: string | null;
		trigger: RuleTrigger;
		last_triggered_at: string | null;
		excluded_vehicle_ids: string[];
	},
	vehicles: Awaited<ReturnType<typeof getVehiclesByUser>>,
	trackersByVehicle: Map<string, Awaited<ReturnType<typeof recomputeTrackerStatuses>>>,
	timezone: string
): Promise<NextFireInfo> {
	const normalizedTrigger = normalizeWorkflowTrigger(rule.trigger);
	const now = Date.now();
	const today = localToday(timezone, new Date(now));
	const firedAt = parseFiredAtMap(rule.last_triggered_at);

	const excludedVehicleIds = new Set(rule.excluded_vehicle_ids);
	const scopedVehicles = (
		rule.vehicle_id ? vehicles.filter((v) => v.id === rule.vehicle_id) : vehicles
	).filter((v) => !excludedVehicleIds.has(v.id));

	if (scopedVehicles.length === 0) return { kind: 'none' };

	switch (normalizedTrigger.kind) {
		case 'maintenance':
		case 'date': {
			let bestMeasurementRemaining = Infinity;
			let bestMeasurementUnit = 'km';
			let bestMeasurementTrackerName = '';
			let bestDateFireAt = '';
			let bestDateTrackerName = '';
			let hasReady = false;
			let allWaiting = true;
			let hasAnyTracker = false;

			for (const vehicle of scopedVehicles) {
				const trackers = trackersByVehicle.get(vehicle.id) ?? [];

				for (const tracker of trackers) {
					hasAnyTracker = true;
					const notifiedBy = ((tracker.state as Record<string, unknown>)?.notified_by ??
						{}) as Record<string, string>;
					const alreadyFired = !!notifiedBy[rule.id];

					if (!alreadyFired) allWaiting = false;
					if (alreadyFired) continue;

					const trackerName = tracker.template?.name ?? '';

					if (normalizedTrigger.kind === 'maintenance') {
						const evaluation = evaluateMaintenanceTrigger(
							normalizedTrigger,
							vehicle,
							tracker,
							tracker.template
						);
						if (!evaluation) continue;

						if (evaluation.readyAtCurrentMeasurement) {
							hasReady = true;
						} else if (evaluation.measurementUntilFire < bestMeasurementRemaining) {
							bestMeasurementRemaining = evaluation.measurementUntilFire;
							bestMeasurementUnit = evaluation.measurement.unit;
							bestMeasurementTrackerName = trackerName;
						}
					} else {
						if (tracker.next_due_at === null) continue;
						const evaluation = evaluateDateTrigger(normalizedTrigger, tracker.next_due_at, today);

						if (evaluation.matches) {
							hasReady = true;
						} else if (!bestDateFireAt || evaluation.fireAt < bestDateFireAt) {
							bestDateFireAt = evaluation.fireAt;
							bestDateTrackerName = trackerName;
						}
					}
				}
			}

			if (!hasAnyTracker) return { kind: 'none' };
			if (hasReady) return { kind: 'ready' };
			if (allWaiting) return { kind: 'waiting' };

			if (normalizedTrigger.kind === 'maintenance') {
				if (bestMeasurementRemaining < Infinity) {
					return {
						kind: 'measurement',
						remaining: bestMeasurementRemaining,
						unit: bestMeasurementUnit,
						trackerName: bestMeasurementTrackerName
					};
				}
				return { kind: 'waiting' };
			}

			if (bestDateFireAt) {
				return { kind: 'date', fireAt: bestDateFireAt, trackerName: bestDateTrackerName };
			}
			return { kind: 'waiting' };
		}

		case 'no_odometer_update': {
			const due: (FiredEntry | undefined)[] = [];
			let soonest: number | null = null;
			for (const vehicle of scopedVehicles) {
				const lastActivity = await lastOdometerActivity(vehicle);
				const fireAt = Date.parse(lastActivity) + normalizedTrigger.days * DAY_MS;
				if (fireAt <= now)
					due.push(firedEntry(firedAt, vehicle.id, odometerCooldownTarget(lastActivity)));
				else if (soonest === null || fireAt < soonest) soonest = fireAt;
			}
			return (
				dueTargetsInfo(due, rule.trigger, now) ??
				(soonest === null
					? { kind: 'none' }
					: { kind: 'date', fireAt: new Date(soonest).toISOString() })
			);
		}

		case 'calendar_date': {
			const { month, day } = normalizedTrigger;
			if (isCalendarDay(today, month, day)) {
				const entries = scopedVehicles.map((v) => firedAt[cooldownKey(v.id)]);
				return dueTargetsInfo(entries, rule.trigger, now) ?? { kind: 'none' };
			}
			const next = nextCalendarOccurrence(month, day, today);
			return next ? { kind: 'date', fireAt: next.toISOString() } : { kind: 'none' };
		}

		case 'document_expiring': {
			const due: (FiredEntry | undefined)[] = [];
			let soonest: number | null = null;
			for (const vehicle of scopedVehicles) {
				const docs = await db.query.documents.findMany({
					where: and(eq(documents.vehicle_id, vehicle.id))
				});
				for (const doc of docs) {
					if (!doc.expires_at) continue;
					const daysUntil = daysUntilDate(doc.expires_at, today);
					if (daysUntil < 0) continue;
					if (daysUntil <= normalizedTrigger.daysBefore) {
						due.push(
							firedAt[cooldownKey(vehicle.id, documentCooldownTarget(doc.id, doc.expires_at))]
						);
						continue;
					}
					const fireAt = today.getTime() + (daysUntil - normalizedTrigger.daysBefore) * DAY_MS;
					if (soonest === null || fireAt < soonest) soonest = fireAt;
				}
			}
			return (
				dueTargetsInfo(due, rule.trigger, now) ??
				(soonest === null
					? { kind: 'none' }
					: { kind: 'date', fireAt: new Date(soonest).toISOString() })
			);
		}
	}
}
