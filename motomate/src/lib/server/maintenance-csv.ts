import type { ServiceLog, FinanceTransaction, VehicleNote } from '#lib/db/schema.js';
import { serverT } from '#lib/i18n/server.js';

export interface ReportSelection {
	serviceLogs: ServiceLog[];
	financeTransactions?: FinanceTransaction[];
	excludedTrackerIds?: string[];
	dateFrom?: string;
	dateTo?: string;
	includeFinanceSummary?: boolean;
}

function inRange(date: string, from?: string, to?: string): boolean {
	return (!from || date >= from) && (!to || date.slice(0, 10) <= to);
}

export function logTrackerIds(log: ServiceLog): string[] {
	return [...new Set([log.tracker_id, ...((log.serviced_tracker_ids as string[]) ?? [])])].filter(
		(id): id is string => !!id
	);
}

export function selectReportEntries(opts: ReportSelection) {
	const excluded = new Set(opts.excludedTrackerIds ?? []);
	const serviceLogs = opts.serviceLogs.filter((log) => {
		if (!inRange(log.performed_at, opts.dateFrom, opts.dateTo)) return false;
		const ids = logTrackerIds(log);
		return ids.length === 0 || !ids.every((id) => excluded.has(id));
	});
	const financeTransactions = opts.includeFinanceSummary
		? (opts.financeTransactions ?? []).filter((t) =>
				inRange(t.performed_at, opts.dateFrom, opts.dateTo)
			)
		: [];
	return { serviceLogs, financeTransactions };
}

export function csvCell(value: string | number | null | undefined): string {
	let s = value == null ? '' : String(value);
	// Spreadsheets run cells that start with these as formulas
	if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
	return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function buildMaintenanceCsv(
	opts: ReportSelection & {
		trackerNames: Map<string, string>;
		notes?: VehicleNote[];
		odometerUnit: string;
		locale: string;
	}
): Promise<string> {
	const { serviceLogs, financeTransactions } = selectReportEntries(opts);
	const t = (key: string) => serverT(key, opts.locale);
	const k = 'vehicle.edit.settings.report.csv.';

	const header = await Promise.all(
		['date', 'type', 'item', 'odometer', 'unit', 'amount', 'currency', 'notes'].map((c) => t(k + c))
	);
	const [service, expense, note] = await Promise.all(
		['typeService', 'typeExpense', 'typeNote'].map((c) => t(k + c))
	);

	const rows: (string | number | null)[][] = [];
	for (const log of serviceLogs) {
		rows.push([
			log.performed_at.slice(0, 10),
			service,
			logTrackerIds(log)
				.map((id) => opts.trackerNames.get(id))
				.filter(Boolean)
				.join(', '),
			log.odometer_at_service || null,
			log.odometer_at_service ? opts.odometerUnit : null,
			log.cost_cents != null ? log.cost_cents / 100 : null,
			log.cost_cents != null ? log.currency : null,
			[log.notes, log.remark].filter(Boolean).join('\n')
		]);
	}
	for (const txn of financeTransactions) {
		rows.push([
			txn.performed_at.slice(0, 10),
			expense,
			await t('finance.categories.' + txn.category),
			txn.odometer_at_transaction ?? null,
			txn.odometer_at_transaction ? opts.odometerUnit : null,
			txn.amount_cents / 100,
			txn.currency,
			txn.notes
		]);
	}
	for (const n of opts.notes ?? []) {
		if (!inRange(n.created_at, opts.dateFrom, opts.dateTo)) continue;
		rows.push([n.created_at.slice(0, 10), note, n.title, null, null, null, null, n.content]);
	}

	rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
	return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
