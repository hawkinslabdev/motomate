import { browserNumberFormat, formatLocale } from '#lib/utils/format.js';
import type { RequestHandler } from './$types';
import { error } from '@sveltejs/kit';
import { getVehicleById } from '#lib/db/repositories/vehicles.js';
import { getServiceLogsByVehicle } from '#lib/db/repositories/service-logs.js';
import { getTrackersByVehicle } from '#lib/db/repositories/maintenance.js';
import { getDocumentsByIds } from '#lib/db/repositories/documents.js';
import { getFinanceTransactionsByVehicle } from '#lib/db/repositories/finance-transactions.js';
import { getNotesByVehicle } from '#lib/db/repositories/notes.js';
import { getStorage } from '#lib/storage/index.js';
import { buildMaintenanceReport } from '#lib/pdf/maintenance-report.js';
import { buildMaintenanceCsv } from '#lib/server/maintenance-csv.js';

export const GET: RequestHandler = async ({ locals, params, url, request }) => {
	if (!locals.user) error(401, 'Unauthorized');

	const vehicle = await getVehicleById(params.id, locals.user.id);
	if (!vehicle) error(404, 'Not found');

	const isoDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
	const dateFrom = isoDate(url.searchParams.get('from'));
	const dateTo = isoDate(url.searchParams.get('to'));
	const noFinance = url.searchParams.has('noFinance');
	const noAttachments = url.searchParams.has('noAttachments');
	const withNotes = url.searchParams.has('includeNotes');

	const [serviceLogs, trackers, financeTransactions, notes] = await Promise.all([
		getServiceLogsByVehicle(params.id, locals.user.id),
		getTrackersByVehicle(params.id, locals.user.id),
		getFinanceTransactionsByVehicle(params.id, locals.user.id),
		withNotes ? getNotesByVehicle(params.id, locals.user.id) : Promise.resolve([])
	]);

	const trackerNames = new Map(trackers.map((t) => [t.id, t.template.name]));
	const reportLogs = serviceLogs.filter((l) => !l.is_reminder);

	const excludedTrackerIds =
		(locals.user.settings?.page_prefs?.maintenance_report_pdf?.[params.id] as
			string[] | undefined) ?? [];
	const safeName = vehicle.name.replace(/[^a-zA-Z0-9-]/g, '_');
	const dateStr = new Date().toISOString().slice(0, 10);

	if (url.searchParams.get('format') === 'csv') {
		const csv = await buildMaintenanceCsv({
			serviceLogs: reportLogs,
			financeTransactions,
			notes,
			trackerNames,
			excludedTrackerIds,
			dateFrom,
			dateTo,
			includeFinanceSummary: !noFinance,
			odometerUnit: vehicle.odometer_unit,
			locale: locals.user.settings?.locale ?? 'en'
		});
		return new Response(csv, {
			headers: {
				'Content-Type': 'text/csv; charset=utf-8',
				'Content-Disposition': `attachment; filename="maintenance-report-${safeName}-${dateStr}.csv"`,
				'Cache-Control': 'no-store'
			}
		});
	}

	const docs: Awaited<ReturnType<typeof getDocumentsByIds>> = [];
	const docBuffers = new Map<string, Buffer>();

	if (!noAttachments) {
		const allDocIds = [...new Set(reportLogs.flatMap((l) => (l.attachments as string[]) ?? []))];
		const fetched = allDocIds.length ? await getDocumentsByIds(allDocIds, locals.user.id) : [];
		docs.push(...fetched);

		const storage = getStorage();
		await Promise.all(
			fetched.map(async (doc) => {
				try {
					const buf = await storage.getBuffer(doc.storage_key);
					docBuffers.set(doc.id, buf);
				} catch {
					// skip missing files
				}
			})
		);
	}

	const locale = formatLocale(
		locals.user.settings?.locale ?? 'en',
		locals.user.settings?.number_format ??
			browserNumberFormat(request.headers.get('accept-language'))
	);

	const pdf = await buildMaintenanceReport({
		vehicle,
		serviceLogs: reportLogs,
		trackerNames,
		docs,
		docBuffers,
		locale,
		excludedTrackerIds,
		dateFrom,
		dateTo,
		includeFinanceSummary: !noFinance,
		financeTransactions,
		includeAttachments: !noAttachments,
		notes
	});

	return new Response(pdf.buffer as ArrayBuffer, {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `attachment; filename="maintenance-report-${safeName}-${dateStr}.pdf"`,
			'Cache-Control': 'no-store'
		}
	});
};
