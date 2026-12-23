import { z } from 'zod';
import {
	DOC_TYPES,
	FINANCE_CATEGORIES,
	HIDEABLE_VEHICLE_TABS,
	VEHICLE_TYPES
} from '../db/schema.js';
import { DEFAULT_ODOMETER_UNIT, DISTANCE_UNITS, MEASUREMENT_UNITS } from '../utils/measurement.js';
import { NUMBER_FORMATS } from '../utils/format.js';
import { APPEARANCE_OPTIONS } from '../utils/appearance.js';
import { DUE_SOON_WINDOWS } from '../utils/tracker-status.js';

const MeasurementUnitSchema = z.enum(MEASUREMENT_UNITS);
const DistanceUnitSchema = z.enum(DISTANCE_UNITS);

// Coercion helpers: form data and presets both produce null, undefined or "" for optional numbers

/** Optional integer: null / undefined / "" > undefined; coerces strings to number */
const optInt = (min?: number, max?: number) =>
	z.preprocess(
		(v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
		min !== undefined && max !== undefined
			? z.number().int().min(min).max(max).optional()
			: min !== undefined
				? z.number().int().min(min).optional()
				: z.number().int().optional()
	);

/** Optional positive integer (>0): null / undefined / "" > undefined */
const optPosInt = () =>
	z.preprocess(
		(v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
		z.number().int().positive().optional()
	);

/** Required integer: coerces strings; rejects null / undefined / "" */
const reqInt = (min = 0) =>
	z.preprocess(
		(v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
		z.number().int().min(min)
	);

/** Optional string: "" / null -> undefined */
const optStr = (maxLen?: number) =>
	z.preprocess(
		(v) => (v === '' || v === null ? undefined : v),
		maxLen ? z.string().max(maxLen).optional() : z.string().optional()
	);

// Schemas
export const NotificationChannelsSchema = z
	.object({
		push: z.object({ enabled: z.boolean() }).optional(),
		email: z
			.object({
				enabled: z.boolean(),
				address: z.string().email().optional().or(z.literal('')),
				verified_address: z.string().email().optional().or(z.literal(''))
			})
			.optional(),
		webhook: z
			.object({
				enabled: z.boolean(),
				url: z.string().url().optional().or(z.literal('')),
				auth_header: z.string().max(1000).optional()
			})
			.optional(),
		home_assistant: z
			.object({
				enabled: z.boolean(),
				webhook_url: z.string().url().optional().or(z.literal(''))
			})
			.optional()
	})
	.optional();

const PagePrefsSchema = z.object({
	maintenance: z.object({ sortBy: z.enum(['status', 'name', 'last']).optional() }).optional(),
	documents: z
		.object({
			sortBy: z.enum(['newest', 'oldest', 'name']).optional(),
			viewMode: z.enum(['list', 'table', 'timeline']).optional(),
			columnVisibility: z.record(z.string(), z.boolean()).optional()
		})
		.optional(),
	finance: z
		.object({
			groupBy: z.enum(['category', 'year', 'description', 'none']).optional(),
			last_category: z.string().max(64).optional(),
			viewMode: z.enum(['timeline', 'table']).optional(),
			columnVisibility: z.record(z.string(), z.boolean()).optional(),
			columnOrder: z.array(z.string()).optional()
		})
		.optional(),
	travels: z
		.object({
			sortBy: z.enum(['newest', 'oldest', 'name']).optional(),
			filterBy: z.enum(['all', 'past', 'upcoming']).optional()
		})
		.optional(),
	timeline: z
		.object({
			showService: z.boolean().optional(),
			showOdometer: z.boolean().optional(),
			showNotes: z.boolean().optional(),
			showTravel: z.boolean().optional(),
			showFinance: z.boolean().optional(),
			showReminder: z.boolean().optional()
		})
		.optional(),
	notes: z
		.object({
			sortBy: z.enum(['newest', 'oldest', 'name']).optional(),
			viewMode: z.enum(['timeline', 'table']).optional(),
			columnVisibility: z.record(z.string(), z.boolean()).optional()
		})
		.optional(),
	maintenance_report_pdf: z.record(z.string(), z.array(z.string())).optional(),
	maintenance_report_opts: z
		.record(
			z.string(),
			z.object({
				includeAttachments: z.boolean().optional(),
				includeNotes: z.boolean().optional()
			})
		)
		.optional(),
	insights: z
		.object({
			vehicleId: z.string().max(64).optional(),
			timeRange: z.enum(['6m', '1y', '2y', 'all']).optional(),
			mileageMode: z.enum(['odometer', 'delta']).optional(),
			costMode: z.enum(['monthly', 'cumulative']).optional(),
			showServiceEvents: z.boolean().optional()
		})
		.optional()
});

// http(s) only: a stored file:// or gopher:// endpoint would be handed straight to a server-side fetch.
const optUrl = z
	.string()
	.url()
	.max(500)
	.refine((v) => v.startsWith('http://') || v.startsWith('https://'), 'URL must use http or https')
	.optional()
	.or(z.literal(''));

export const IntegrationsSchema = z
	.object({
		s3: z
			.object({
				enabled: z.boolean(),
				endpoint: optUrl,
				region: z.string().max(64).optional(),
				bucket: z.string().max(255).optional(),
				access_key: z.string().max(255).optional(),
				secret_key: z.string().max(2000).optional(),
				last_sync_at: z.string().max(40).nullable().optional()
			})
			.optional(),
		paperless: z
			.object({
				enabled: z.boolean(),
				url: optUrl,
				token: z.string().max(2000).optional(),
				include_reports: z.boolean().optional(),
				last_sync_at: z.string().max(40).nullable().optional()
			})
			.optional()
	})
	.optional();

const CurrencySchema = z.string().regex(/^[A-Za-z]{3}$/);

// Invalid stored values fall back.
export const UserSettingsSchema = z.object({
	theme: z.enum(['system', 'light', 'dark']).default('system'),
	appearance: z
		.object({
			dark: z.enum(APPEARANCE_OPTIONS.dark).optional(),
			text: z.enum(APPEARANCE_OPTIONS.text).optional(),
			accent: z.enum(APPEARANCE_OPTIONS.accent).optional(),
			density: z.enum(APPEARANCE_OPTIONS.density).optional(),
			motion: z.enum(APPEARANCE_OPTIONS.motion).optional()
		})
		.optional(),
	currency: CurrencySchema.default('EUR').catch('EUR'),
	odometer_unit: DistanceUnitSchema.default(DEFAULT_ODOMETER_UNIT),
	locale: z
		.string()
		.regex(/^[a-z]{2}(-[A-Z]{2})?$/)
		.default('en')
		.catch('en'),
	number_format: z.enum(NUMBER_FORMATS).nullable().optional(),
	due_soon_window: z.enum(DUE_SOON_WINDOWS).optional(),
	session_days: z.number().int().min(1).max(365).optional(),
	detected_number_format: z.enum(NUMBER_FORMATS).nullable().optional(),
	display_name: z.string().min(1).max(80).trim().nullable().optional(),
	notification_channels: NotificationChannelsSchema,
	favorite_vehicle: z.string().nonempty().max(64).nullable().optional(),
	avatar_key: z.string().max(500).nullable().optional(),
	avatar_seed: z.string().max(64).nullable().optional(),
	oidc_sub: z.string().max(255).nullable().optional(),
	reauth_until: z.string().max(40).nullable().optional(),
	reauth_session: z.string().max(255).nullable().optional(),
	page_prefs: PagePrefsSchema.optional(),
	integrations: IntegrationsSchema,
	mcp: z.object({ enabled: z.boolean(), allow_delete: z.boolean().optional() }).optional()
});

export const CreateUserSchema = z.object({
	email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
	password: z.string().min(8, 'Use at least 8 characters').max(128).optional()
});

export const LoginSchema = z.object({
	email: z.string().max(254).email('Please enter a valid email address').toLowerCase().trim(),
	password: z.string().min(1, 'Enter your password')
});

export const MagicLinkRequestSchema = z.object({
	email: z.string().email().toLowerCase().trim()
});

const VehicleMetaSchema = z.object({
	color: optStr(50),
	notes: optStr(2000),
	insurance_expires: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional(),
	registration_expires: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional(),
	displacement_cc: optPosInt(),
	fuel_type: z.enum(['petrol', 'diesel', 'electric', 'hybrid']).optional(),
	avatar_emoji: optStr(10),
	pinned_doc_id: optStr(50),
	pinned_doc_label: optStr(80),
	hidden_tabs: z.array(z.enum(HIDEABLE_VEHICLE_TABS)).max(HIDEABLE_VEHICLE_TABS.length).optional()
});

export const CreateVehicleSchema = z.object({
	type: z.enum(VEHICLE_TYPES).default('motorcycle'),
	name: z.string().min(1).max(100).trim(),
	make: z.string().min(1).max(100).trim(),
	model: z.string().min(1).max(100).trim(),
	year: reqInt(1900),
	vin: optStr(17),
	license_plate: optStr(20),
	current_odometer: z.preprocess(
		(v) => (v === '' || v === null || v === undefined ? 0 : Number(v)),
		z.number().int().min(0)
	),
	odometer_unit: MeasurementUnitSchema.default(DEFAULT_ODOMETER_UNIT),
	meta: VehicleMetaSchema.default({})
});

export const UpdateVehicleSchema = CreateVehicleSchema.extend({
	type: z.enum(VEHICLE_TYPES),
	odometer_unit: MeasurementUnitSchema,
	meta: VehicleMetaSchema
})
	.partial()
	.extend({
		sort_order: optInt(),
		cover_image_key: z.string().max(500).nullish(),
		purchase_price_cents: z.number().int().min(0).nullable().optional(),
		purchase_price_currency: CurrencySchema.nullable().optional(),
		sold_price_cents: z.number().int().min(0).nullable().optional(),
		sold_price_currency: CurrencySchema.nullable().optional()
	});

export const CreateTaskTemplateSchema = z.object({
	vehicle_id: optStr(),
	name: z.string().min(1).max(200).trim(),
	category: z.enum(['oil', 'tire', 'chain', 'brake', 'custom']).default('custom'),
	description: optStr(500),
	// Accept null (from presets), undefined, "" (from forms), or a valid number
	interval_km: optPosInt(),
	interval_months: optPosInt(),
	part_numbers: z.array(z.string().max(100)).default([]),
	is_preset: z.boolean().default(false),
	enabled: z.boolean().default(true)
});

export const CreateServiceLogSchema = z.object({
	vehicle_id: z.string().min(1),
	tracker_id: optStr(),
	performed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
	odometer_at_service: reqInt(0),
	cost_cents: optInt(0),
	currency: CurrencySchema.default('EUR'),
	notes: optStr(2000),
	parts_used: z
		.array(
			z.object({
				name: z.string().min(1).max(200),
				part_number: optStr(50),
				cost_cents: optInt(0)
			})
		)
		.default([]),
	attachments: z.array(z.string()).default([]),
	remark: optStr(200),
	serviced_tracker_ids: z.array(z.string()).default([]),
	is_reminder: z.boolean().optional().default(false)
});

export const CreateDocumentSchema = z.object({
	vehicle_id: z.string().min(1),
	name: z.string().min(1).max(200).trim(), // original filename
	title: z.string().max(200).trim().optional().nullable(), // user-facing description
	doc_type: z.enum(DOC_TYPES).default('service'),
	storage_key: z.string().min(1),
	mime_type: z.string().min(1),
	size_bytes: reqInt(0),
	expires_at: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.optional()
});

export const RuleTriggerSchema = z.discriminatedUnion('type', [
	z.object({ type: z.literal('odometer_upcoming'), km_before: z.number().int().positive() }),
	z.object({ type: z.literal('odometer_overdue'), km_past: z.number().int().min(0) }),
	z.object({ type: z.literal('date_upcoming'), days_before: z.number().int().positive() }),
	z.object({ type: z.literal('date_overdue'), days_past: z.number().int().min(0) }),
	z.object({
		type: z.literal('calendar_date'),
		month: z.number().int().min(1).max(12),
		day: z.number().int().min(1).max(31)
	}),
	z.object({ type: z.literal('no_odometer_update'), days: z.number().int().positive() }),
	z.object({ type: z.literal('document_expiring'), days_before: z.number().int().positive() })
]);

const RuleNotificationSchema = z.object({
	title: z.string().min(1).max(200),
	body: z.string().min(1).max(1000)
});

export const CreateWorkflowRuleSchema = z.object({
	vehicle_id: optStr(),
	name: z.string().min(1).max(200).trim(),
	description: optStr(500),
	trigger: RuleTriggerSchema,
	actions: RuleNotificationSchema,
	enabled: z.boolean().default(true)
});

export const UpdateWorkflowTriggerSchema = z.object({
	id: z.string().min(1),
	trigger: RuleTriggerSchema
});

export const UpdateWorkflowExcludedVehiclesSchema = z.object({
	id: z.string().min(1),
	excluded_vehicle_ids: z.array(z.string().min(1))
});

export const OdometerUpdateSchema = z.object({
	current_odometer: reqInt(0)
});

export const CreateTravelSchema = z.object({
	vehicle_id: z.string().min(1),
	start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
	duration_days: reqInt(1),
	title: z.string().min(1).max(200).trim(),
	remark: optStr(2000),
	total_expenses_cents: optInt(0),
	currency: CurrencySchema.default('EUR'),
	gpx_document_ids: z.array(z.string()).default([])
});

export const UpdateTravelSchema = CreateTravelSchema.partial().omit({ vehicle_id: true });

export const CreateApiKeySchema = z.object({
	name: z.string().min(1).max(80).trim(),
	scope: z.enum(['read', 'read_write']).default('read_write'),
	mcp: z.boolean().default(true),
	expires_duration_days: z.preprocess(
		(v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
		z.number().int().positive().optional()
	)
});

export const ApiServiceLogSchema = z.object({
	performed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
	odometer_at_service: z.number().int().min(0),
	tracker_ids: z.array(z.string()).optional().default([]),
	cost_cents: z.number().int().min(0).optional(),
	notes: z.string().max(2000).optional(),
	remark: z.string().max(200).optional()
});

export const ApiOdometerSchema = z.object({
	odometer: z.number().int().min(0),
	recorded_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
	remark: z.string().max(500).optional()
});

export const ApiFinanceTransactionSchema = z.object({
	category: z.enum(FINANCE_CATEGORIES).default('other'),
	amount_cents: z.number().int(),
	performed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
	notes: z.string().max(500).optional(),
	odometer_at_transaction: z.number().int().min(0).optional()
});

export const PushSubscriptionSchema = z.object({
	endpoint: z.url({ protocol: /^https$/ }),
	keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) })
});
