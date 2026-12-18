import { normalizeWorkflowTrigger } from './triggers.js';
import type { RuleTrigger } from '#lib/db/schema.js';

export function getCooldownHours(trigger: RuleTrigger): number {
	const t = normalizeWorkflowTrigger(trigger);
	if (t.kind === 'no_odometer_update') return t.days * 24;
	if (t.kind === 'document_expiring') return Math.min(t.daysBefore, 7) * 24;
	return 23;
}

export type FiredEntry = { at: string; n: number };

// Values were plain timestamps before stepped repeats; those count as one send.
export function parseFiredAtMap(raw: string | null): Record<string, FiredEntry> {
	if (!raw) return {};
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return {};
	}
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
	const map: Record<string, FiredEntry> = {};
	for (const [key, value] of Object.entries(parsed)) {
		const entry: FiredEntry | null =
			typeof value === 'string'
				? { at: value, n: 1 }
				: value && typeof value.at === 'string'
					? { at: value.at, n: Number(value.n) || 1 }
					: null;
		if (entry && !Number.isNaN(Date.parse(entry.at))) map[key] = entry;
	}
	return map;
}

const ODOMETER_MAX_GAP_MS = 90 * 86_400_000;

// Odometer reminder gaps double after each send, up to 90 days.
export function nextAllowedAt(trigger: RuleTrigger, entry: FiredEntry): number {
	const base = getCooldownHours(trigger) * 3_600_000;
	const at = Date.parse(entry.at);
	if (normalizeWorkflowTrigger(trigger).kind !== 'no_odometer_update') return at + base;
	return at + Math.min(base * 2 ** (entry.n - 1), Math.max(base, ODOMETER_MAX_GAP_MS));
}

// last_triggered_at maps the per-target cooldowns, so the latest entry is when the rule last fired
export function lastFiredAt(raw: string | null): string | null {
	const times = Object.values(parseFiredAtMap(raw)).map((e) => e.at);
	if (times.length === 0) return null;
	return times.reduce((latest, t) => (Date.parse(t) > Date.parse(latest) ? t : latest));
}

// "22-8" means 22:00 to 08:00 local; "off" or "" disables
export function isQuietHour(timezone: string, now = new Date(), window = '22-8'): boolean {
	const m = /^(\d{1,2})(?::\d{2})?\D+?(\d{1,2})(?::\d{2})?$/.exec(window.trim());
	if (!m) return false;
	const [start, end] = [Number(m[1]), Number(m[2])];
	if (start > 23 || end > 23) return false;
	let hour: number;
	try {
		hour = Number(
			new Intl.DateTimeFormat('en-GB', {
				hour: 'numeric',
				hourCycle: 'h23',
				timeZone: timezone
			}).format(now)
		);
	} catch {
		hour = now.getUTCHours();
	}
	return start <= end ? hour >= start && hour < end : hour >= start || hour < end;
}

export function cooldownKey(vehicleId: string, documentId?: string): string {
	return documentId ? `${vehicleId}/${documentId}` : vehicleId;
}

// Midnight UTC of the calendar date in timezone; an invalid timezone falls back to UTC.
export function localToday(timezone: string, now = new Date()): Date {
	let date: string;
	try {
		date = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
	} catch {
		date = now.toISOString().slice(0, 10);
	}
	return new Date(`${date}T00:00:00Z`);
}

// Odometer entries stay until a new reading replaces them: their send count sets the next gap.
export function activeCooldowns(
	raw: string | null,
	trigger: RuleTrigger,
	now = Date.now()
): Record<string, FiredEntry> {
	const keepAll = normalizeWorkflowTrigger(trigger).kind === 'no_odometer_update';
	return Object.fromEntries(
		Object.entries(parseFiredAtMap(raw)).filter(
			([, entry]) => keepAll || nextAllowedAt(trigger, entry) > now
		)
	);
}

export function isCalendarDay(today: Date, month: number, day: number): boolean {
	return today.getUTCMonth() + 1 === month && today.getUTCDate() === day;
}

export function daysUntilDate(date: string, today: Date): number {
	return Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - today.getTime()) / 86_400_000);
}

// A renewed document has a new expiry date and starts a new cooldown.
export function documentCooldownTarget(documentId: string, expiresAt: string): string {
	return `${documentId}:${expiresAt}`;
}

// A new odometer reading starts a new episode of reminders.
export function odometerCooldownTarget(lastActivity: string): string {
	return `odo:${lastActivity}`;
}

// Odometer entries were keyed by vehicle alone before episodes.
export function firedEntry(
	map: Record<string, FiredEntry>,
	vehicleId: string,
	target?: string
): FiredEntry | undefined {
	return map[cooldownKey(vehicleId, target)] ?? map[vehicleId];
}
