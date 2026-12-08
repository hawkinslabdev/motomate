import { normalizeWorkflowTrigger } from './triggers.js';
import type { RuleTrigger } from '#lib/db/schema.js';

export function getCooldownHours(trigger: RuleTrigger): number {
	const t = normalizeWorkflowTrigger(trigger);
	if (t.kind === 'no_odometer_update') return t.days * 24;
	if (t.kind === 'document_expiring') return Math.min(t.daysBefore, 7) * 24;
	return 23;
}

export function parseFiredAtMap(raw: string | null): Record<string, string> {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw);
		if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
			return parsed as Record<string, string>;
		}
	} catch {
		/* ignore malformed JSON */
	}
	return {};
}

// last_triggered_at maps the per-target cooldownss, so the latest entry is when the rule last fired
export function lastFiredAt(raw: string | null): string | null {
	const times = Object.values(parseFiredAtMap(raw)).filter(
		(t) => typeof t === 'string' && !Number.isNaN(Date.parse(t))
	);
	if (times.length === 0) return null;
	return times.reduce((latest, t) => (t > latest ? t : latest));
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

// Drops entries older than the cooldown.
export function activeCooldowns(
	raw: string | null,
	cooldownHours: number,
	now = Date.now()
): Record<string, string> {
	return Object.fromEntries(
		Object.entries(parseFiredAtMap(raw)).filter(
			([, at]) => (now - Date.parse(at)) / 3_600_000 < cooldownHours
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
