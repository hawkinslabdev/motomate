export type NextFireInfo =
	| { kind: 'ready' }
	| { kind: 'cooldown'; until: string }
	| { kind: 'waiting' }
	| { kind: 'measurement'; remaining: number; unit: string; trackerName: string }
	| { kind: 'date'; fireAt: string; trackerName?: string }
	| { kind: 'none' };

// today is midnight UTC of the user's local date. Returns null for a date that never occurs, such as febr 30?
export function nextCalendarOccurrence(month: number, day: number, today: Date): Date | null {
	const year = today.getUTCFullYear();
	// 29 February repeats within 8 years
	for (let y = year; y <= year + 8; y++) {
		const candidate = new Date(Date.UTC(y, month - 1, day));
		if (candidate.getUTCMonth() !== month - 1) continue;
		if (candidate >= today) return candidate;
	}
	return null;
}
