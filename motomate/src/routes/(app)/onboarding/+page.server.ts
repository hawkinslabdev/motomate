import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { createVehicle } from '#lib/db/repositories/vehicles.js';
import {
	getPresetsForType,
	seedPresetsForVehicle,
	updateTrackerAfterService
} from '#lib/db/repositories/maintenance.js';
import { createServiceLog } from '#lib/db/repositories/service-logs.js';
import { markOnboardingDone, updateUserSettings } from '#lib/db/repositories/users.js';
import { seedPresetRulesForUser } from '#lib/db/repositories/workflow.js';
import { locales as localeMap } from '#lib/i18n/locales.js';
import { VEHICLE_TYPES } from '#lib/db/schema.js';
import {
	DEFAULT_ODOMETER_UNIT,
	getMeasurementBasis,
	isDistanceUnit,
	isMeasurementUnit,
	resolveDistanceUnitPreference
} from '#lib/utils/measurement.js';

type LocaleMessages = {
	onboarding: {
		lastService: { setupNote: string };
		presets: {
			tasks: Record<string, string>;
			descriptions: Record<string, string>;
		};
	};
};

const localeMessages: Record<string, LocaleMessages> = localeMap;

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user?.onboarding_done) redirect(302, '/dashboard');
	const intervals = (unit: 'km' | 'h') =>
		Object.fromEntries(
			VEHICLE_TYPES.map((type) => [
				type,
				Object.fromEntries(
					getPresetsForType(type, unit).map((p) => [
						p.key,
						[('interval_km' in p ? p.interval_km : null) ?? null, p.interval_months ?? null]
					])
				)
			])
		);
	return {
		defaultOdometerUnit: resolveDistanceUnitPreference(locals.user?.settings?.odometer_unit),
		presetIntervals: { distance: intervals('km'), hours: intervals('h') }
	};
};

export const actions: Actions = {
	skip: async ({ locals }) => {
		await markOnboardingDone(locals.user!.id);
		await seedPresetRulesForUser(locals.user!.id);
		redirect(302, '/vehicles');
	},
	complete: async ({ request, locals }) => {
		if (locals.user?.onboarding_done) redirect(302, '/dashboard');
		const data = Object.fromEntries(await request.formData());
		const userId = locals.user!.id;
		const userLocale = (locals.user as any)?.settings?.locale ?? 'en';
		const messages = localeMessages[userLocale] ?? localeMessages['en'];
		const setupNote = messages.onboarding.lastService.setupNote;
		const tasks = messages.onboarding.presets.tasks;
		const descs = messages.onboarding.presets.descriptions;

		const vehicleType = String(data.vehicle_type ?? 'motorcycle');
		const rawOdometerUnit = data.odometer_unit;
		const odometerUnit = isMeasurementUnit(rawOdometerUnit)
			? rawOdometerUnit
			: DEFAULT_ODOMETER_UNIT;
		const vehicleInput = {
			type: vehicleType,
			name: String(data.name),
			make: String(data.make),
			model: String(data.model),
			year: Number(data.year),
			vin: String(data.vin ?? '').trim() || undefined,
			license_plate: String(data.license_plate ?? '').trim() || undefined,
			current_odometer: Number(data.odometer ?? 0),
			odometer_unit: odometerUnit
		};

		let vehicle;
		try {
			vehicle = await createVehicle(userId, vehicleInput);
		} catch (e) {
			console.error('Onboarding vehicle create failed', e);
			return fail(400, { error: true });
		}

		const categories =
			getMeasurementBasis(odometerUnit) === 'duration'
				? []
				: String(data.categories ?? 'oil,tire,chain_lube,chain_tension,brake')
						.split(',')
						.filter(Boolean);

		const nameMap: Record<string, { name: string; description?: string }> = {};
		for (const key of categories) {
			nameMap[key] = { name: tasks[key] ?? key, description: descs[key] };
		}

		const seeded = await seedPresetsForVehicle(
			userId,
			vehicle.id,
			categories,
			vehicleInput.current_odometer,
			nameMap,
			vehicleType,
			odometerUnit
		);

		const lastServiceDate = String(data.last_service_date ?? '').trim();
		// Clamp to current odometer; a service cannot have happened beyond what the vehicle shows
		const lastServiceOdo = Math.min(
			Number(data.last_service_odometer),
			vehicleInput.current_odometer
		);
		const hasLastService =
			lastServiceDate && /^\d{4}-\d{2}-\d{2}$/.test(lastServiceDate) && lastServiceOdo > 0;

		if (hasLastService) {
			const oil = seeded.find(({ template }) => template.category === 'oil')?.tracker;
			await createServiceLog(userId, {
				vehicle_id: vehicle.id,
				tracker_id: oil?.id,
				performed_at: lastServiceDate,
				odometer_at_service: lastServiceOdo,
				notes: setupNote
			});
			if (oil) await updateTrackerAfterService(oil.id, vehicle.id, lastServiceDate, lastServiceOdo);
		}

		const settingsUpdate: { display_name?: string; odometer_unit?: 'km' | 'mi' } = {};
		const rawDisplayName = String(data.display_name ?? '').trim();
		if (rawDisplayName && rawDisplayName.length <= 80) settingsUpdate.display_name = rawDisplayName;
		// 'h' (duration) vehicles don't change the account's distance-unit default.
		if (isDistanceUnit(odometerUnit)) settingsUpdate.odometer_unit = odometerUnit;
		if (Object.keys(settingsUpdate).length > 0) {
			await updateUserSettings(userId, settingsUpdate);
		}
		await markOnboardingDone(userId);
		await seedPresetRulesForUser(userId);
		redirect(302, `/vehicles/${vehicle.id}/maintenance?setup=1`);
	}
};
