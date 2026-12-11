import { eq, and } from 'drizzle-orm';
import { addMonths, parseISO, formatISO } from 'date-fns';
import { db, sqlite } from '../index.js';
import { task_templates, active_trackers, vehicles, service_logs, users } from '../schema.js';
import { CreateTaskTemplateSchema } from '../../validators/schemas.js';
import { DUE_SOON_WINDOWS } from '../../utils/tracker-status.js';
import { getVehicleById, resolveVehicleDistanceMeasurement } from './vehicles.js';
import type {
	InsertTaskTemplate,
	InsertActiveTracker,
	TaskTemplate,
	ActiveTracker
} from '../schema.js';
import { generateId } from '../../utils/id.js';
import {
	DEFAULT_ODOMETER_UNIT,
	areMeasurementsComparable,
	compareMeasurements,
	isDistanceUnit,
	resolveMeasurementValue,
	type MeasurementBasis,
	type MeasurementUnit,
	type MeasurementValue
} from '../../utils/measurement.js';

import { locales } from '#lib/i18n/locales.js';

type ResolvedTemplateInterval = {
	interval_measurement: number | null;
	interval_unit: MeasurementUnit | null;
	basis: MeasurementBasis | null;
	interval_km: number | null;
};

type ResolvedTrackerFields = {
	last_done_measurement: number | null;
	next_due_measurement: number | null;
	measurement_unit: MeasurementUnit | null;
	basis: MeasurementBasis | null;
	last_done_odometer: number | null;
	next_due_odometer: number | null;
};

function resolveDistanceMeasurementFromLegacy(
	value: number | null | undefined,
	unit: MeasurementUnit | null | undefined
): MeasurementValue | null {
	if (value == null) return null;
	const distanceUnit = isDistanceUnit(unit) ? unit : DEFAULT_ODOMETER_UNIT;
	return resolveMeasurementValue(value, distanceUnit);
}

function resolveTemplateMeasurementInterval(
	template: Pick<TaskTemplate, 'interval_measurement' | 'interval_unit' | 'interval_km'>
): ResolvedTemplateInterval {
	const canonical = resolveMeasurementValue(template.interval_measurement, template.interval_unit);
	if (canonical) {
		return {
			interval_measurement: canonical.value,
			interval_unit: canonical.unit,
			basis: canonical.basis,
			interval_km: canonical.basis === 'distance' ? canonical.value : null
		};
	}

	const legacy = resolveDistanceMeasurementFromLegacy(template.interval_km, template.interval_unit);
	if (legacy) {
		return {
			interval_measurement: legacy.value,
			interval_unit: legacy.unit,
			basis: legacy.basis,
			interval_km: legacy.value
		};
	}

	return {
		interval_measurement: null,
		interval_unit: null,
		basis: null,
		interval_km: null
	};
}

function hydrateTaskTemplate(template: TaskTemplate): TaskTemplate {
	const interval = resolveTemplateMeasurementInterval(template);
	return {
		...template,
		interval_measurement: interval.interval_measurement,
		interval_unit: interval.interval_unit,
		interval_km: interval.interval_km
	};
}

function resolveTrackerMeasurementFields(
	tracker: Pick<
		ActiveTracker,
		| 'last_done_measurement'
		| 'last_done_odometer'
		| 'next_due_measurement'
		| 'next_due_odometer'
		| 'measurement_unit'
	>
): ResolvedTrackerFields {
	const lastDoneCanonical = resolveMeasurementValue(
		tracker.last_done_measurement,
		tracker.measurement_unit
	);
	const nextDueCanonical = resolveMeasurementValue(
		tracker.next_due_measurement,
		tracker.measurement_unit
	);
	const canUseLegacyDistance =
		tracker.measurement_unit == null || isDistanceUnit(tracker.measurement_unit);
	const lastDoneLegacy = canUseLegacyDistance
		? resolveDistanceMeasurementFromLegacy(tracker.last_done_odometer, tracker.measurement_unit)
		: null;
	const nextDueLegacy = canUseLegacyDistance
		? resolveDistanceMeasurementFromLegacy(tracker.next_due_odometer, tracker.measurement_unit)
		: null;
	const lastDone = lastDoneCanonical ?? lastDoneLegacy;
	const nextDue = nextDueCanonical ?? nextDueLegacy;
	const basis = lastDone?.basis ?? nextDue?.basis ?? null;
	const measurementUnit = lastDone?.unit ?? nextDue?.unit ?? tracker.measurement_unit ?? null;

	return {
		last_done_measurement: lastDone?.value ?? null,
		next_due_measurement: nextDue?.value ?? null,
		measurement_unit: measurementUnit,
		basis,
		last_done_odometer: basis === 'distance' ? (lastDone?.value ?? null) : null,
		next_due_odometer: basis === 'distance' ? (nextDue?.value ?? null) : null
	};
}

function hydrateTracker<T extends ActiveTracker>(tracker: T): T {
	const resolved = resolveTrackerMeasurementFields(tracker);
	return {
		...tracker,
		last_done_measurement: resolved.last_done_measurement,
		next_due_measurement: resolved.next_due_measurement,
		measurement_unit: resolved.measurement_unit,
		last_done_odometer: resolved.last_done_odometer,
		next_due_odometer: resolved.next_due_odometer
	};
}

function getTrackerComparableMeasurementUnit(
	tracker: Pick<
		ActiveTracker,
		| 'last_done_measurement'
		| 'last_done_odometer'
		| 'next_due_measurement'
		| 'next_due_odometer'
		| 'measurement_unit'
	>,
	template: Pick<TaskTemplate, 'interval_measurement' | 'interval_unit' | 'interval_km'>
): MeasurementUnit | null {
	const resolvedTracker = resolveTrackerMeasurementFields(tracker);
	if (resolvedTracker.measurement_unit) {
		return resolvedTracker.measurement_unit;
	}

	return resolveTemplateMeasurementInterval(template).interval_unit;
}

// Preset task templates

export const PRESET_TEMPLATES_BY_TYPE = {
	motorcycle: [
		{
			key: 'oil',
			name: 'Oil & Filter Change',
			category: 'oil' as const,
			description: 'Engine oil and oil filter replacement',
			interval_km: 10000,
			interval_months: 12
		},
		{
			key: 'tire',
			name: 'Tire Pressure & Wear Check',
			category: 'tire' as const,
			description: 'Check tyre pressure and inspect tread depth',
			interval_km: null,
			interval_months: 1
		},
		{
			key: 'chain_lube',
			name: 'Chain Clean & Lube',
			category: 'chain' as const,
			description: 'Clean and lubricate the chain',
			interval_km: 500,
			interval_months: null
		},
		{
			key: 'chain_tension',
			name: 'Chain Tension Check',
			category: 'chain' as const,
			description: 'Check and adjust chain tension',
			interval_km: 1000,
			interval_months: null
		},
		{
			key: 'brake',
			name: 'Brake Pads & Fluid',
			category: 'brake' as const,
			description: 'Inspect brake pads and replace brake fluid',
			interval_km: 10000,
			interval_months: 24
		}
	],
	scooter: [
		{
			key: 'oil',
			name: 'Oil Change',
			category: 'oil' as const,
			description: 'Engine oil replacement',
			interval_km: 3000,
			interval_months: 12
		},
		{
			key: 'tire',
			name: 'Tire Pressure & Wear Check',
			category: 'tire' as const,
			description: 'Check tyre pressure and inspect tread depth',
			interval_km: null,
			interval_months: 1
		},
		{
			key: 'belt',
			name: 'Drive Belt Check',
			category: 'custom' as const,
			description: 'Inspect and replace the drive belt',
			interval_km: 10000,
			interval_months: 12
		},
		{
			key: 'brake',
			name: 'Brake Pads & Fluid',
			category: 'brake' as const,
			description: 'Inspect brake pads and replace brake fluid',
			interval_km: 8000,
			interval_months: 24
		},
		{
			key: 'air_filter',
			name: 'Air Filter',
			category: 'custom' as const,
			description: 'Clean or replace the air filter',
			interval_km: 6000,
			interval_months: 12
		}
	],
	bike: [
		{
			key: 'tire',
			name: 'Tire Pressure & Wear Check',
			category: 'tire' as const,
			description: 'Check tyre pressure and inspect tread depth',
			interval_km: null,
			interval_months: 1
		},
		{
			key: 'chain_lube',
			name: 'Chain Lubrication',
			category: 'chain' as const,
			description: 'Clean and lubricate the chain',
			interval_km: 500,
			interval_months: 1
		},
		{
			key: 'brake',
			name: 'Brake Adjustment',
			category: 'brake' as const,
			description: 'Inspect and adjust brake pads and cables',
			interval_km: 2000,
			interval_months: 12
		},
		{
			key: 'cable_check',
			name: 'Cable & Gear Check',
			category: 'custom' as const,
			description: 'Inspect cables, housing, and gear shifting',
			interval_km: null,
			interval_months: 12
		}
	],
	other: [
		{
			key: 'oil',
			name: 'Oil & Filter Change',
			category: 'oil' as const,
			description: 'Engine oil and oil filter replacement',
			interval_km: 10000,
			interval_months: 12
		},
		{
			key: 'tire',
			name: 'Tire Pressure & Wear Check',
			category: 'tire' as const,
			description: 'Check tyre pressure and inspect tread depth',
			interval_km: null,
			interval_months: 1
		},
		{
			key: 'brake',
			name: 'Brake Pads & Fluid',
			category: 'brake' as const,
			description: 'Inspect brake pads and replace brake fluid',
			interval_km: 20000,
			interval_months: 24
		},
		{
			key: 'air_filter',
			name: 'Air Filter',
			category: 'custom' as const,
			description: 'Clean or replace the air filter',
			interval_km: 15000,
			interval_months: 24
		},
		{
			key: 'battery',
			name: 'Battery Check',
			category: 'custom' as const,
			description: 'Inspect battery terminals and charge level',
			interval_km: null,
			interval_months: 12
		}
	]
};

const HOUR_PRESET_TEMPLATES_BY_TYPE = {
	motorcycle: [
		{
			key: 'oil',
			name: 'Oil & Filter Change',
			category: 'oil' as const,
			description: 'Engine oil and oil filter replacement',
			interval_km: 15,
			interval_months: null
		},
		{
			key: 'tire',
			name: 'Tire Pressure & Wear Check',
			category: 'tire' as const,
			description: 'Check tyre pressure and inspect tread depth',
			interval_km: 20,
			interval_months: null
		},
		{
			key: 'chain_lube',
			name: 'Chain Clean & Lube',
			category: 'chain' as const,
			description: 'Clean and lubricate the chain',
			interval_km: 5,
			interval_months: null
		},
		{
			key: 'chain_tension',
			name: 'Chain Tension Check',
			category: 'chain' as const,
			description: 'Check and adjust chain tension',
			interval_km: 10,
			interval_months: null
		},
		{
			key: 'brake',
			name: 'Brake Pads & Fluid',
			category: 'brake' as const,
			description: 'Inspect brake pads and replace brake fluid',
			interval_km: 25,
			interval_months: null
		}
	],
	scooter: [],
	bike: [],
	other: [
		{
			key: 'oil',
			name: 'Oil & Filter Change',
			category: 'oil' as const,
			description: 'Engine oil and oil filter replacement',
			interval_km: 15,
			interval_months: null
		},
		{
			key: 'tire',
			name: 'Tire Pressure & Wear Check',
			category: 'tire' as const,
			description: 'Check tyre pressure and inspect tread depth',
			interval_km: 20,
			interval_months: null
		},
		{
			key: 'chain_lube',
			name: 'Chain Clean & Lube',
			category: 'chain' as const,
			description: 'Clean and lubricate the chain',
			interval_km: 5,
			interval_months: null
		},
		{
			key: 'chain_tension',
			name: 'Chain Tension Check',
			category: 'chain' as const,
			description: 'Check and adjust chain tension',
			interval_km: 10,
			interval_months: null
		},
		{
			key: 'brake',
			name: 'Brake Pads & Fluid',
			category: 'brake' as const,
			description: 'Inspect brake pads and replace brake fluid',
			interval_km: 25,
			interval_months: null
		}
	]
} as const;

// Backwards compat

export function getPresetsForType(
	type: string,
	measurementUnit: MeasurementUnit = DEFAULT_ODOMETER_UNIT
) {
	if (measurementUnit === 'h') {
		return (
			HOUR_PRESET_TEMPLATES_BY_TYPE[type as keyof typeof HOUR_PRESET_TEMPLATES_BY_TYPE] ??
			HOUR_PRESET_TEMPLATES_BY_TYPE.motorcycle
		);
	}

	return (
		PRESET_TEMPLATES_BY_TYPE[type as keyof typeof PRESET_TEMPLATES_BY_TYPE] ??
		PRESET_TEMPLATES_BY_TYPE.motorcycle
	);
}

// Task templates
export async function createTaskTemplate(userId: string, input: unknown): Promise<TaskTemplate> {
	const parsed = CreateTaskTemplateSchema.parse(input);
	const vehicle = parsed.vehicle_id ? await getVehicleById(parsed.vehicle_id, userId) : undefined;
	if (parsed.vehicle_id && !vehicle) throw new Error('Vehicle not found');
	const id = generateId();
	const row: InsertTaskTemplate = {
		...parsed,
		id,
		user_id: userId,
		interval_measurement: parsed.interval_km,
		interval_unit: parsed.interval_km ? (vehicle?.odometer_unit ?? DEFAULT_ODOMETER_UNIT) : null
	};
	await db.insert(task_templates).values(row);
	return hydrateTaskTemplate(
		(await db.query.task_templates.findFirst({
			where: eq(task_templates.id, id)
		})) as TaskTemplate
	);
}

export async function getTemplatesByUser(userId: string): Promise<TaskTemplate[]> {
	const rows = await db.query.task_templates.findMany({
		where: and(eq(task_templates.user_id, userId), eq(task_templates.enabled, true))
	});
	return rows.map(hydrateTaskTemplate);
}

export async function seedPresetsForVehicle(
	userId: string,
	vehicleId: string,
	selectedKeys: string[] = ['oil', 'tire', 'chain_lube', 'chain_tension', 'brake'],
	currentOdometer: number = 0,
	nameMap: Record<string, { name: string; description?: string }> = {},
	vehicleType: string = 'motorcycle',
	measurementUnit: MeasurementUnit = DEFAULT_ODOMETER_UNIT
): Promise<{ template: TaskTemplate; tracker: ActiveTracker }[]> {
	const results = [];
	for (const preset of getPresetsForType(vehicleType, measurementUnit)) {
		if (!selectedKeys.includes(preset.key)) continue;
		const override = nameMap[preset.key];
		const template = await createTaskTemplate(userId, {
			...preset,
			name: override?.name ?? preset.name,
			description: override?.description ?? preset.description,
			vehicle_id: vehicleId,
			is_preset: true
		});
		const tracker = await createTracker(vehicleId, template.id, currentOdometer);
		results.push({ template, tracker });
	}
	return results;
}

// Active trackers

/*
 * Creates a tracker with default due values from the template.
 * * KM intervals set next_due_odometer to currentOdometer + interval_km.
 * * Date intervals set next_due_at to today + interval_months.
 **/
export async function createTracker(
	vehicleId: string,
	templateId: string,
	currentOdometer: number = 0
): Promise<ActiveTracker> {
	const template = await db.query.task_templates.findFirst({
		where: eq(task_templates.id, templateId)
	});
	const interval = template ? resolveTemplateMeasurementInterval(template) : null;

	const today = new Date().toISOString().slice(0, 10);
	let next_due_measurement: number | null = null;
	let next_due_odometer: number | null = null;
	let next_due_at: string | null = null;

	if (interval?.interval_measurement != null) {
		next_due_measurement = currentOdometer + interval.interval_measurement;
		if (interval.basis === 'distance') {
			next_due_odometer = next_due_measurement;
		}
	}
	if (template?.interval_months) {
		next_due_at = formatISO(addMonths(parseISO(today), template.interval_months), {
			representation: 'date'
		});
	}

	const id = generateId();
	const row: InsertActiveTracker = {
		id,
		vehicle_id: vehicleId,
		template_id: templateId,
		next_due_measurement,
		next_due_odometer,
		measurement_unit: interval?.interval_unit ?? null,
		next_due_at
	};
	await db.insert(active_trackers).values(row);
	return hydrateTracker(
		(await db.query.active_trackers.findFirst({
			where: eq(active_trackers.id, id)
		})) as ActiveTracker
	);
}

export async function getTrackersByVehicle(vehicleId: string, userId: string) {
	const vehicle = await getVehicleById(vehicleId, userId);
	if (!vehicle) return [];
	const rows = await db.query.active_trackers.findMany({
		where: eq(active_trackers.vehicle_id, vehicleId),
		with: { template: true }
	});
	return rows.map((row) => ({
		...hydrateTracker(row),
		template: hydrateTaskTemplate(row.template)
	}));
}

export async function applyDefaultTrackersFromHistory(
	vehicleId: string,
	userId: string,
	serviceLogs: { performed_at: string; odometer_at_service: number }[],
	locale?: string,
	vehicleType: string = 'motorcycle',
	measurementUnit: MeasurementUnit = DEFAULT_ODOMETER_UNIT
): Promise<void> {
	const userLocale = locale ?? 'en';
	const messages = locales[userLocale as keyof typeof locales] ?? locales['en'];
	const tasks = messages.onboarding.presets.tasks as Record<string, string>;
	const descs = messages.onboarding.presets.descriptions as Record<string, string>;

	const vehiclePresets = getPresetsForType(vehicleType, measurementUnit);
	const nameMap: Record<string, { name: string; description?: string }> = {};
	for (const p of vehiclePresets) {
		nameMap[p.key] = {
			name: tasks[p.key] ?? p.name,
			description: descs[p.key] ?? p.description
		};
	}

	if (serviceLogs.length === 0) {
		await seedPresetsForVehicle(
			userId,
			vehicleId,
			vehiclePresets.map((p) => p.key),
			0,
			nameMap,
			vehicleType,
			measurementUnit
		);
		return;
	}

	const sorted = [...serviceLogs].sort((a, b) => b.performed_at.localeCompare(a.performed_at));
	const latest = sorted[0];
	const currentOdometer = latest.odometer_at_service;

	const kmStats = new Map<string, number[]>();
	for (const log of serviceLogs) {
		const key = log.performed_at.slice(0, 7);
		kmStats.set(key, (kmStats.get(key) ?? []).concat([log.odometer_at_service]));
	}

	const avgKmPerMonth = (() => {
		const months = new Set(serviceLogs.map((l) => l.performed_at.slice(0, 7))).size;
		if (months <= 1) return null;
		const range = serviceLogs.length / months;
		return range > 0 ? range : null;
	})();

	const presetIntervals: Record<string, { km: number | null; months: number | null }> = {};
	for (const p of vehiclePresets) {
		presetIntervals[p.key] = { km: p.interval_km ?? null, months: p.interval_months ?? null };
	}

	const derivedIntervals: Record<string, { km: number | null; months: number | null }> = {};
	for (const [key, stats] of kmStats) {
		if (stats.length >= 2) {
			const sortedKm = [...stats].sort((a, b) => b - a);
			const diff = sortedKm[0] - sortedKm[sortedKm.length - 1];
			const interval = Math.round(diff / (sortedKm.length - 1));
			if (interval > 0 && interval < 50000) {
				const preset = presetIntervals[key];
				if (!preset || (preset.km !== null && interval < preset.km * 1.5)) {
					derivedIntervals[key] = {
						km: interval,
						months: avgKmPerMonth ? Math.round(12 / avgKmPerMonth) : null
					};
				}
			}
		}
	}

	for (const key of Object.keys(presetIntervals)) {
		const derived = derivedIntervals[key];
		const preset = presetIntervals[key];
		if (derived) {
			nameMap[key] = {
				...nameMap[key],
				description: `Recurring maintenance (auto-detected from ${serviceLogs.length} service entries)`
			};
			presetIntervals[key] = {
				km: derived.km ?? preset.km,
				months: derived.months ?? preset.months
			};
		}
	}

	const results = [];
	for (const preset of vehiclePresets) {
		const template = await createTaskTemplate(userId, {
			...preset,
			name: nameMap[preset.key]?.name ?? preset.name,
			description: nameMap[preset.key]?.description ?? preset.description,
			vehicle_id: vehicleId,
			interval_km: presetIntervals[preset.key].km,
			interval_months: presetIntervals[preset.key].months,
			is_preset: true
		});

		const tracker = await createTrackerWithHistory(
			vehicleId,
			template.id,
			currentOdometer,
			latest.performed_at
		);
		results.push({ template, tracker });
	}
}

async function createTrackerWithHistory(
	vehicleId: string,
	templateId: string,
	currentOdometer: number,
	lastServiceDate: string
): Promise<ActiveTracker> {
	const template = await db.query.task_templates.findFirst({
		where: eq(task_templates.id, templateId)
	});
	const interval = template ? resolveTemplateMeasurementInterval(template) : null;

	let last_done_measurement: number | null = null;
	let next_due_measurement: number | null = null;
	let next_due_odometer: number | null = null;
	let next_due_at: string | null = null;

	if (interval?.basis === 'distance' && interval.interval_measurement != null) {
		last_done_measurement = currentOdometer;
		next_due_measurement = currentOdometer + interval.interval_measurement;
		next_due_odometer = next_due_measurement;
	}
	if (template?.interval_months) {
		next_due_at = formatISO(addMonths(parseISO(lastServiceDate), template.interval_months), {
			representation: 'date'
		});
	}

	const id = generateId();
	const row: InsertActiveTracker = {
		id,
		vehicle_id: vehicleId,
		template_id: templateId,
		last_done_measurement,
		next_due_measurement,
		measurement_unit: interval?.interval_unit ?? null,
		next_due_odometer,
		next_due_at,
		last_done_at: lastServiceDate,
		last_done_odometer: interval?.basis === 'distance' ? currentOdometer : null
	};
	await db.insert(active_trackers).values(row);
	return hydrateTracker(
		(await db.query.active_trackers.findFirst({
			where: eq(active_trackers.id, id)
		})) as ActiveTracker
	);
}

export async function updateTrackerAfterService(
	trackerId: string,
	vehicleId: string,
	performedAt: string,
	odometerAtService: number
): Promise<void> {
	const tracker = await db.query.active_trackers.findFirst({
		where: and(eq(active_trackers.id, trackerId), eq(active_trackers.vehicle_id, vehicleId)),
		with: { template: true }
	});
	if (!tracker) return;

	const tmpl = tracker.template;
	const interval = resolveTemplateMeasurementInterval(tmpl);
	let next_due_at: string | null = null;
	let last_done_measurement: number | null = null;
	let next_due_measurement: number | null = null;
	let next_due_odometer: number | null = null;

	if (tmpl.interval_months) {
		next_due_at = formatISO(addMonths(parseISO(performedAt), tmpl.interval_months), {
			representation: 'date'
		});
	}
	if (interval.basis === 'distance' && interval.interval_measurement != null) {
		last_done_measurement = odometerAtService;
		next_due_measurement = odometerAtService + interval.interval_measurement;
		next_due_odometer = next_due_measurement;
	}

	// Clear the per-rule cooldown on service so a new overdue crossing notifies fresh
	const currentState = (tracker.state as Record<string, unknown>) ?? {};
	await db
		.update(active_trackers)
		.set({
			last_done_at: performedAt,
			last_done_measurement,
			last_done_odometer: interval.basis === 'distance' ? odometerAtService : null,
			next_due_at,
			next_due_measurement,
			next_due_odometer,
			measurement_unit: interval.interval_unit,
			status: 'ok',
			state: { ...currentState, notified_by: {} },
			updated_at: new Date().toISOString()
		})
		.where(and(eq(active_trackers.id, trackerId), eq(active_trackers.vehicle_id, vehicleId)));
}

/**
 * Directly override a tracker's state. Pass `undefined` for next_due_* to
 * auto-compute from the (possibly updated) interval + last_done values.
 * Pass `null` to explicitly clear a field.
 */
export async function updateTrackerState(
	trackerId: string,
	vehicleId: string,
	data: {
		name?: string;
		description?: string | null;
		interval_km?: number | null;
		interval_months?: number | null;
		last_done_at?: string | null;
		last_done_odometer?: number | null;
		next_due_odometer?: number | null; // undefined = auto-compute
		next_due_at?: string | null; // undefined = auto-compute
		reminder_only?: boolean;
	}
): Promise<void> {
	const tracker = await db.query.active_trackers.findFirst({
		where: and(eq(active_trackers.id, trackerId), eq(active_trackers.vehicle_id, vehicleId)),
		with: { template: true }
	});
	if (!tracker) return;
	const vehicle = await db.query.vehicles.findFirst({ where: eq(vehicles.id, vehicleId) });
	const vehicleDistanceUnit = vehicle?.odometer_unit ?? DEFAULT_ODOMETER_UNIT;

	// Update template interval if provided
	const templatePatch: Partial<typeof task_templates.$inferInsert> = {};
	if (data.name !== undefined) templatePatch.name = data.name;
	if (data.description !== undefined) templatePatch.description = data.description;
	if (data.interval_km !== undefined) {
		templatePatch.interval_km = data.interval_km;
		templatePatch.interval_measurement = data.interval_km;
		templatePatch.interval_unit = data.interval_km != null ? vehicleDistanceUnit : null;
	}
	if (data.interval_months !== undefined) templatePatch.interval_months = data.interval_months;
	if (Object.keys(templatePatch).length > 0) {
		await db
			.update(task_templates)
			.set(templatePatch)
			.where(eq(task_templates.id, tracker.template_id));
	}

	const effectiveTemplate = hydrateTaskTemplate({
		...tracker.template,
		...templatePatch
	} as TaskTemplate);
	const effectiveInterval = resolveTemplateMeasurementInterval(effectiveTemplate);
	const effectiveIntervalMonths =
		data.interval_months !== undefined ? data.interval_months : tracker.template.interval_months;
	const lastDoneAt = data.last_done_at !== undefined ? data.last_done_at : tracker.last_done_at;
	const existingTrackerFields = resolveTrackerMeasurementFields(tracker);
	const lastDoneMeasurement =
		data.last_done_odometer !== undefined
			? data.last_done_odometer
			: existingTrackerFields.last_done_measurement;

	// Compute next_due from interval + last_done when caller didn't override
	let nextDueMeasurement: number | null;
	if (data.next_due_odometer !== undefined) {
		nextDueMeasurement = data.next_due_odometer;
	} else if (
		effectiveInterval.basis === 'distance' &&
		effectiveInterval.interval_measurement != null
	) {
		nextDueMeasurement =
			lastDoneMeasurement != null
				? lastDoneMeasurement + effectiveInterval.interval_measurement
				: effectiveInterval.interval_measurement;
	} else {
		nextDueMeasurement = null;
	}

	let nextDueAt: string | null;
	if (data.next_due_at !== undefined) {
		nextDueAt = data.next_due_at;
	} else if (effectiveIntervalMonths && lastDoneAt) {
		nextDueAt = formatISO(addMonths(parseISO(lastDoneAt), effectiveIntervalMonths), {
			representation: 'date'
		});
	} else {
		nextDueAt = null;
	}

	const trackerPatch: Partial<typeof active_trackers.$inferInsert> = {
		last_done_at: lastDoneAt,
		last_done_measurement: lastDoneMeasurement,
		last_done_odometer: effectiveInterval.basis === 'distance' ? lastDoneMeasurement : null,
		next_due_measurement: nextDueMeasurement,
		next_due_odometer: effectiveInterval.basis === 'distance' ? nextDueMeasurement : null,
		next_due_at: nextDueAt,
		measurement_unit: effectiveInterval.interval_unit,
		updated_at: new Date().toISOString()
	};
	if (data.reminder_only !== undefined) trackerPatch.reminder_only = data.reminder_only;

	await db
		.update(active_trackers)
		.set(trackerPatch)
		.where(and(eq(active_trackers.id, trackerId), eq(active_trackers.vehicle_id, vehicleId)));
}

/**
 * Re-derive tracker last_done/next_due from the newest service log that should service it.
 * Editing, backdating or deleting an older log must not drag a tracker back previous log's odometer when a later log already serviced it (bug on 10-sept-26).
 */
export async function resyncTrackersFromServiceLogs(
	vehicleId: string,
	trackerIds: (string | null | undefined)[]
): Promise<void> {
	const ids = [...new Set(trackerIds.filter((id): id is string => Boolean(id)))];
	if (ids.length === 0) return;

	const logs = await db.query.service_logs.findMany({
		where: eq(service_logs.vehicle_id, vehicleId)
	});

	for (const trackerId of ids) {
		const serviced = logs
			.filter((l) => l.tracker_id === trackerId || l.serviced_tracker_ids.includes(trackerId))
			.sort(
				(a, b) =>
					b.performed_at.localeCompare(a.performed_at) ||
					(b.measurement_at_service ?? b.odometer_at_service) -
						(a.measurement_at_service ?? a.odometer_at_service)
			);
		const latest = serviced[0];
		if (latest) {
			await updateTrackerAfterService(
				trackerId,
				vehicleId,
				latest.performed_at,
				latest.measurement_at_service ?? latest.odometer_at_service
			);
		} else {
			await updateTrackerState(trackerId, vehicleId, {
				last_done_at: null,
				last_done_odometer: null
			});
		}
	}
}

export async function deleteTracker(
	trackerId: string,
	vehicleId: string,
	userId: string
): Promise<void> {
	if (!(await getVehicleById(vehicleId, userId))) return;
	await db
		.delete(active_trackers)
		.where(and(eq(active_trackers.id, trackerId), eq(active_trackers.vehicle_id, vehicleId)));
}

// recalculates vehicle trackers in a single transaction and returns them to avoid extra reads
const DUE_SOON: Record<
	(typeof DUE_SOON_WINDOWS)[number],
	{ factor: number; maxDistance: number; maxDays: number }
> = {
	conservative: { factor: 0.1, maxDistance: 250, maxDays: 7 },
	balanced: { factor: 0.2, maxDistance: 500, maxDays: 14 },
	early: { factor: 0.3, maxDistance: 1000, maxDays: 30 }
};

export async function recomputeTrackerStatuses(
	vehicleId: string,
	currentOdometer: number
): Promise<(ActiveTracker & { template: TaskTemplate })[]> {
	const vehicle = await db.query.vehicles.findFirst({ where: eq(vehicles.id, vehicleId) });
	const vehicleMeasurement = vehicle
		? resolveVehicleDistanceMeasurement(vehicle)
		: (resolveMeasurementValue(currentOdometer, DEFAULT_ODOMETER_UNIT) ?? {
				value: currentOdometer,
				unit: DEFAULT_ODOMETER_UNIT,
				basis: 'distance'
			});
	const trackers = await db.query.active_trackers.findMany({
		where: eq(active_trackers.vehicle_id, vehicleId),
		with: { template: true }
	});
	const owner = vehicle
		? await db.query.users.findFirst({
				where: eq(users.id, vehicle.user_id),
				columns: { settings: true }
			})
		: undefined;
	const dueSoon = DUE_SOON[owner?.settings?.due_soon_window ?? 'balanced'];
	const today = new Date().toISOString().slice(0, 10);
	const now = new Date().toISOString();

	// Compute all changes in memory first, then write in one transaction
	type Patch = { id: string; fields: Partial<typeof active_trackers.$inferInsert> };
	const patches: Patch[] = [];
	const results: (ActiveTracker & { template: TaskTemplate })[] = [];

	for (const t of trackers) {
		const template = hydrateTaskTemplate(t.template);
		const interval = resolveTemplateMeasurementInterval(template);
		const resolvedTracker = resolveTrackerMeasurementFields(t);
		const effectiveMeasurementUnit = interval.interval_unit;
		let nextDueMeasurement = resolvedTracker.next_due_measurement;
		let nextDueAt = t.next_due_at;
		const lastDoneMeasurement = resolvedTracker.last_done_measurement;
		const needsInit = lastDoneMeasurement === null && t.last_done_at === null;
		const fields: Partial<typeof active_trackers.$inferInsert> = {};

		if (needsInit && nextDueMeasurement === null && interval.interval_measurement != null) {
			const baseline =
				vehicleMeasurement?.unit === interval.interval_unit ? vehicleMeasurement.value : 0;
			nextDueMeasurement = baseline + interval.interval_measurement;
			fields.next_due_measurement = nextDueMeasurement;
			if (interval.basis === 'distance') {
				fields.next_due_odometer = nextDueMeasurement;
			}
		}
		if (needsInit && nextDueAt === null && template.interval_months) {
			nextDueAt = formatISO(addMonths(parseISO(today), template.interval_months), {
				representation: 'date'
			});
			fields.next_due_at = nextDueAt;
		}
		if (t.measurement_unit !== interval.interval_unit) {
			fields.measurement_unit = interval.interval_unit;
		}
		if (resolvedTracker.last_done_odometer !== t.last_done_odometer) {
			fields.last_done_odometer = resolvedTracker.last_done_odometer;
		}
		if (resolvedTracker.next_due_odometer !== t.next_due_odometer) {
			fields.next_due_odometer = resolvedTracker.next_due_odometer;
		}

		// Compute status
		let status: 'ok' | 'due' | 'overdue' = 'ok';
		const nextDueMeasurementValue = resolveMeasurementValue(
			nextDueMeasurement,
			getTrackerComparableMeasurementUnit(
				{
					last_done_measurement: lastDoneMeasurement,
					last_done_odometer: resolvedTracker.last_done_odometer,
					next_due_measurement: nextDueMeasurement,
					next_due_odometer: resolvedTracker.next_due_odometer,
					measurement_unit: interval.interval_unit
				},
				template
			)
		);
		const kmOverdue =
			(compareMeasurements(vehicleMeasurement, nextDueMeasurementValue) ??
				Number.NEGATIVE_INFINITY) > 0;
		const dateOverdue = nextDueAt !== null && today > nextDueAt;

		if (kmOverdue || dateOverdue) {
			status = 'overdue';
		} else {
			const intervalMeasurement = interval.interval_measurement ?? template.interval_km;
			// Min window is unit-aware: 50 for km/mi (meaningful look-ahead), 1 for hours
			const minWindow = interval.basis === 'duration' ? 1 : 50;
			const kmWindow = intervalMeasurement
				? Math.min(
						dueSoon.maxDistance,
						Math.max(minWindow, Math.round(intervalMeasurement * dueSoon.factor))
					)
				: interval.basis === 'duration'
					? 1
					: dueSoon.maxDistance;
			const kmDueSoon =
				nextDueMeasurementValue != null &&
				areMeasurementsComparable(vehicleMeasurement, nextDueMeasurementValue) &&
				vehicleMeasurement.value >= nextDueMeasurementValue.value - kmWindow;
			const dayWindow = template.interval_months
				? Math.min(
						dueSoon.maxDays,
						Math.max(3, Math.round(template.interval_months * 30 * dueSoon.factor))
					)
				: dueSoon.maxDays / 2;
			const dateDueSoon =
				nextDueAt !== null &&
				new Date(nextDueAt).getTime() - Date.now() < dayWindow * 24 * 60 * 60 * 1000;
			if (kmDueSoon || dateDueSoon) status = 'due';
		}

		if (status !== t.status) {
			fields.status = status;
			// Back to ok means the entry was corrected, so reset the record for the next crossing
			if (status === 'ok') {
				fields.state = { ...((t.state as object) ?? {}), notified_by: {} };
			}
		}

		if (Object.keys(fields).length > 0) {
			fields.updated_at = now;
			patches.push({ id: t.id, fields });
		}

		// Return tracker with locally computed values
		results.push({
			...hydrateTracker(t),
			measurement_unit:
				nextDueMeasurement !== null ? effectiveMeasurementUnit : hydrateTracker(t).measurement_unit,
			template,
			next_due_measurement: nextDueMeasurement,
			next_due_odometer: interval.basis === 'distance' ? nextDueMeasurement : null,
			next_due_at: nextDueAt,
			status
		});
	}

	// Batch all writes in a single transaction
	if (patches.length > 0) {
		sqlite.transaction(() => {
			for (const { id, fields } of patches) {
				db.update(active_trackers).set(fields).where(eq(active_trackers.id, id)).run();
			}
		})();
	}

	return results;
}
